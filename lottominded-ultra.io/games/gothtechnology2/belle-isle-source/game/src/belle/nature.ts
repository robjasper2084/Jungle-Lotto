import {addSurveyVegetation,keepOriginalTree} from './surveyVegetation.ts';
import {referenceTree} from './referenceTrees.ts';
import {ReferenceLeafDisplay,applyLeafOutline} from './referenceLeafDisplay.ts';
import {canopyTint} from './sunsetCanopy.ts';
import {canopyProfile} from './habitatPolicy.ts';
import {NATURE_VIEW_REFRESH_METRES,NatureViewSelection,reuseNatureInstanceSelection,type NatureInstanceSelection} from './natureViewSelection.ts';
import {TreeCameraVisibility,TreeInstanceVisibility,TreeShadowVisibility} from './farTreeVisibility.ts';
import {installMapleShadowReuse} from './mapleShadowReuse.ts';
import {NatureSpatialIndex} from './natureSpatialIndex.ts';
import {NaturePlacementMatrices} from './naturePlacementMatrices.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import type {NatureRenderProbe} from './renderDiagnostics.ts';
import type {ParkTerrain} from './terrain.ts';
import {seasonalMaterial} from './seasonalMaterial.ts';
import {prepareCanopyCoverage} from './canopyCoverage.ts';
import {treeBlend,seasonLook} from './seasonModel.ts';
import {treeCardRange,treeCardWeight} from './treeCardRange.ts';
import {REFERENCE_STYLE,SUNSET_REFERENCE,inSunsetGarden} from './sunsetReferencePolicy.ts';
import * as T from 'three';
import {uploadInstancePrefix} from './instanceUpload.ts';
import {trunkRootHeight,replacedByCherry,cherryTreeSite} from './treeGrounding.ts';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {yieldStartupTask} from './startupWork.ts';
import {stageStartupModel} from './startupAssets.ts';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {natureBudget,type Plant,type NaturePlan} from './naturePlan.ts';
import {localPerformanceProbe,PERF_PROBE_REDUCTIONS} from './performanceProbe.ts';
type Entry={id:string;meshes?:string[];cardSize?:number;cardCenter?:number[];card?:string;triangles:number};
type Manifest={trees:Entry[];ground:Entry[]};
type Pool={id:string;meshes:T.InstancedMesh[];nearVisibility?:TreeInstanceVisibility;far?:T.InstancedMesh[];farVisibility?:TreeInstanceVisibility;farSelection?:NatureInstanceSelection<Plant>;sourceIndices?:ReadonlyMap<Plant,number>;sourceIds?:Uint32Array;card?:T.InstancedMesh;plants:Plant[]};
const previewReplacementsByScene=new WeakMap<T.Scene,ReadonlySet<string>>();
/** An optional preview registers its visual replacements before world startup.
 * Capture the identities per scene; the original source/collision plan remains. */
export function setNaturePreviewReplacements(scene:T.Scene,sites?:ReadonlySet<string>){
 if(sites?.size)previewReplacementsByScene.set(scene,new Set(sites));else previewReplacementsByScene.delete(scene);
}
// One shot, like the packed GLBs. A failed early transfer retries at the
// original load point. Never reuse a plan after addNature mutates its arrays.
function stageNatureJson<A>(base:string,name:string,early:boolean){
 const load=async():Promise<A>=>{
  const response=await fetch(base+name);
  if(!response.ok)throw Error('Nature asset '+name+': '+response.status);
  return response.json();
 };
 let pending=early?load().catch(()=>undefined):undefined;
 return async()=>{
  const request=pending;pending=undefined;
  return (await request)??load();
 };
}

// Safari can fetch the next card while building the current tree pool. Keep
// decoded images bounded and hand ownership to the scene in manifest order.
function* treeCardRequests(entries:Entry[],textures:T.TextureLoader,base:string,appleTablet:boolean){
 const pending:Promise<T.Texture>[]=[];
 let next=0;
 try{
  for(const entry of entries){
   while(next<entries.length&&pending.length<(appleTablet?2:1)){
    const request=textures.loadAsync(base+entries[next++].card);
    // A later card may reject before its turn. Await the original promise
    // below so failures still surface at the corresponding manifest entry.
    request.catch(()=>{});
    pending.push(request);
   }
   yield {entry,takeImage:()=>pending.shift()!};
  }
 }finally{
  for(const request of pending)void request.then(image=>image.dispose(),()=>{});
 }
}

export function stageNatureModels(appleTablet:boolean){
 const base='./belle/nature/';
 return {
  loadTrees:stageStartupModel(base+'seasonal-trees.glb',appleTablet&&!SUNSET_REFERENCE),
  loadCherry:stageStartupModel(base+'cherry.glb?v=blossom-20261110',appleTablet),
  loadManifest:stageNatureJson<Manifest>(base,'manifest.json',appleTablet),
  loadPlacements:stageNatureJson<NaturePlan>(base,'placements.json',appleTablet)
 };
}

export async function addNature(scene:T.Scene,status:(s:string)=>void,terrain?:ParkTerrain,renderProbe?:NatureRenderProbe,singleSample=false,appleTablet=false,models=stageNatureModels(appleTablet)){
 const previewReplacementSites=previewReplacementsByScene.get(scene);previewReplacementsByScene.delete(scene);
 const base='./belle/nature/',loader=new GLTFLoader(),textures=new T.TextureLoader();
 // Overlap packed transfers with placement work. Consume and parse the
 // originals in scene order, including the normal retry on transfer failure.
 const {loadTrees,loadCherry,loadManifest,loadPlacements}=models;
 const [manifest,plan]=await Promise.all([loadManifest(),loadPlacements()]);
 if(REFERENCE_STYLE)plan.trees=plan.trees.filter(p=>!inSunsetGarden(p.x,p.z));
 // Created once; exact source positions and original encounter order remain.
 plan.trees=plan.trees.filter(keepOriginalTree);
 if(terrain){
  await addSurveyVegetation(scene,terrain);
  // Riparian canopy on the Detroit bank. Reuse seasonal trunks, crown LODs
  // and the encounter index. Never place trunks in streets or on the bridge.
  const bank=terrain.map.mainland,avoid=new Set<string>();
  const cell=(x:number,z:number)=>Math.floor(x/8)+','+Math.floor(z/8);
  for(const road of terrain.map.roads)for(let i=1;i<road.points.length;i++){
   const [x,z]=road.points[i-1],dx=road.points[i][0]-x,dz=road.points[i][1]-z;
   if(Math.hypot(x,z)>2100||x>240)continue;
   const count=Math.ceil(Math.hypot(dx,dz)/6);
   for(let j=0;j<count;j++)avoid.add(cell(x+dx*j/count,z+dz*j/count));
  }
  const blocked=(x:number,z:number)=>{
   for(const i of [-1,0,1])for(const j of [-1,0,1])if(avoid.has(cell(x+8*i,z+8*j)))return true;
   return false;
  };
  for(const p of plan.trees)avoid.add(cell(p.x,p.z));
  for(let i=1;i<bank.length;i++){
   const [x,z]=bank[i-1],dx=bank[i][0]-x,dz=bank[i][1]-z,L=Math.hypot(dx,dz);
   if(L>250||Math.hypot(x-94,z-161)>1720)continue;
   for(let d=3;d<L;d+=6){
    const t=.5+.5*Math.sin(i*284.3+d*13.62);
    for(const sign of [-1,1]){
     const side=sign*(9+43*t*t),a=x+(dx*d+dz*side)/L,b=z+(dz*d-dx*side)/L;
     if(!terrain.contains(a,b,bank)||Math.hypot(a-95,b-160)<68||blocked(a,b)||terrain.obstructed(a,b,5)||!terrain.land(a,b))continue;
     plan.trees.push({id:t>.32?'maple':'willow',x:a,y:terrain.height(a,b),z:b,scale:.72+.56*t,yaw:d+.5*i,tint:.85+.17*t});
    }
   }
  }
 }
 const boundsCounts=new URLSearchParams(location.search).has('profile')?{requests:0,transforms:0}:undefined;
 const replacedInPreview=(p:Plant)=>previewReplacementSites?.has(p.x.toFixed(3)+','+p.z.toFixed(3))===true;
 const treeIndex=new NatureSpatialIndex(plan.trees.filter(p=>!replacedByCherry(p)&&!replacedInPreview(p)));
 const groundIndex=new NatureSpatialIndex(plan.ground);
 status('Loading varied trees');
 // Photo-textured trees are used on normal rides. The illustrated trees
 // belong to the opt-in sunset comparison.
 const referenceTrees=SUNSET_REFERENCE;
 const treeSource=referenceTrees?new T.Group():(await loadTrees(loader)).scene;
 const smoothIndices=new Map<string,T.BufferAttribute>();
 const leafDisplays:ReferenceLeafDisplay[]=[];
 if(referenceTrees)for(const entry of manifest.trees)for(const low of [false,true]){
  await yieldStartupTask();
  const tree=referenceTree(entry.id,low,(entry.cardCenter?.[1]??8)*2);
  if(tree.smoothLeafIndex)smoothIndices.set(entry.id,tree.smoothLeafIndex);
  for(const part of ['trunk','leaves'] as const){
   const source=new T.Mesh(tree[part],part==='trunk'?tree.bark:tree.foliage);
   source.name=entry.id+'__'+part+(low?'__lod':'');
   treeSource.add(source);
  }
 }
 treeSource.updateMatrixWorld(true);
 let manualMonth=Math.min(12,Math.max(1,Number(localStorage.getItem('belle-season-month'))||7));
 const month={value:manualMonth},seasons:ReturnType<typeof seasonalMaterial>[]=[];
 const pools:Pool[]=[],dummy=new T.Object3D(),tint=new T.Color();
 function instance(source:T.Mesh,count:number,name:string,shadow:boolean,rootOffset=0){
  const geometry=source.geometry.clone().applyMatrix4(source.matrixWorld);geometry.translate(0,-rootOffset,0);
  const materials=Array.isArray(source.material)?source.material:[source.material];
  for(const material of materials){const m=material as T.MeshStandardMaterial;
   m.side=T.DoubleSide;m.roughness=Math.max(.78,m.roughness);m.metalness=0;
   if(m.transparent||m.alphaTest>0){m.transparent=false;m.alphaTest=.45;m.depthWrite=true;}
   if(m.map)m.map.anisotropy=4;
  }
  const mesh=new T.InstancedMesh(geometry,source.material,count);mesh.name=name;mesh.count=0;
  mesh.castShadow=shadow;mesh.userData.seasonalLeaf=/leaves/.test(name);mesh.receiveShadow=true;mesh.frustumCulled=false;
  // Allocate the color attribute before shader warmup, including initially empty pools.
  mesh.setColorAt(0,new T.Color(0xffffff));
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(cacheStaticLocalTransform(mesh));return mesh;
 }
 const riparianFocus=terrain?.map.pois.filter(p=>/^(Sylvan|Nashua|Loop) Canal$/.test(p.name)).map(p=>({x:p.x,z:p.z}))??[];
 const canalCrowns=new WeakMap<Plant,number>();
 const crownOverlap=(p:Plant)=>{let factor=canalCrowns.get(p);if(factor===undefined){
  const distance=riparianFocus.reduce((nearest,q)=>Math.min(nearest,Math.hypot(p.x-q.x,p.z-q.z)),Infinity);
  factor=1+((p.id==='willow'||p.id==='maple'||p.id==='birch') ? .10*Math.max(0,1-distance/145) : 0);
  canalCrowns.set(p,factor);
 }return factor;};
 const canopyCache=new WeakMap<Plant,ReturnType<typeof canopyProfile>>();
 const trees=new Set(['maple','birch','willow','pine']);
 function growth(p:Plant){let g=canopyCache.get(p);if(!g){g=canopyProfile(p);canopyCache.set(p,g);}return g;}
 function plantTint(p:Plant){const c=canopyTint(p.tint,p.canopyTone),tone=trees.has(p.id)?growth(p).tint:1;return tint.setRGB(c[0]*tone,c[1]*tone,c[2]*tone);}
 const placementMatrices=new NaturePlacementMatrices(plan,trees,canopyCache,canalCrowns,dummy.matrix,composePlacementMatrix);
 function composePlacementMatrix(p:Plant,hidden=false,crown=false){dummy.position.set(p.x,p.y,p.z);const leaning=p.id==='willow'||p.id==='birch';const tilt=leaning?.035*Math.sin(p.x*.017+p.z*.013):0;dummy.rotation.set(tilt,p.yaw,tilt*.63);const g=crown&&trees.has(p.id)?growth(p):null;const spread=crown?(leaning?1.06:1)*1.09:1;const canalCrown=crown?crownOverlap(p):1;dummy.scale.set(hidden?0:p.scale*(g?.width??1)*spread*canalCrown,hidden?0:p.scale*(p.heightScale??1)*(g?.height??1),hidden?0:p.scale*(g?.width??1)*spread*canalCrown);placementMatrices.composition();dummy.updateMatrix();return dummy.matrix;}
 function matrix(p:Plant,hidden=false,crown=false){return placementMatrices.get(p,hidden,crown);}
 // Far transforms, color and canopy density depend only on the parsed placement
 // and the fixed canal plan. The current view still computes its own LOD weights.
 const farPlacement=new WeakMap<Plant,{trunk:Float32Array;crown:Float32Array;color:Float32Array;density:number}>();
 function farPlacementFor(p:Plant){
  let placement=farPlacement.get(p);
  if(!placement){
   placement={
    trunk:Float32Array.from(matrix(p).elements),
    crown:Float32Array.from(matrix(p,false,true).elements),
    color:Float32Array.from(plantTint(p).toArray()),
    density:growth(p).density,
   };
   farPlacement.set(p,placement);
  }
  return placement;
 }
 for(const {entry,takeImage} of treeCardRequests(manifest.trees,textures,base,appleTablet)){
  const originalPlants=plan.trees.filter(p=>p.id===entry.id&&!replacedByCherry(p));
  const plants=originalPlants.filter(p=>!replacedInPreview(p));
  const trunk=treeSource.getObjectByName(entry.id+'__trunk') as T.Mesh;
  const rootOffset=trunk?trunkRootHeight(trunk.geometry.attributes.position.array,trunk.matrixWorld.elements[13]):0;
  const meshes:T.InstancedMesh[]=[],far:T.InstancedMesh[]=[];
  for(const low of [false,true])for(const part of ['trunk','leaves']){
   const source=treeSource.getObjectByName(entry.id+'__'+part+(low?'__lod':'')) as T.Mesh;
   if(!source)throw Error('Missing seasonal tree '+entry.id+part);
   const mesh=instance(source,low?plants.length:natureBudget.high.trees,(low?'Distant ':'Nearby ')+entry.id+' '+part,!low,rootOffset);
   const season=seasonalMaterial(Array.isArray(source.material)?source.material[0]:source.material,part==='leaves',low,entry.id==='pine',month,referenceTrees);
   seasons.push(season);mesh.material=season.material;
   mesh.geometry.setAttribute('lodWeight',new T.InstancedBufferAttribute(new Float32Array(low?plants.length:natureBudget.high.trees),1));
   if(part==='leaves')mesh.geometry.setAttribute('canopyDensity',new T.InstancedBufferAttribute(new Float32Array(low?plants.length:natureBudget.high.trees).fill(1),1).setUsage(T.DynamicDrawUsage));
   if(!referenceTrees&&part==='leaves')prepareCanopyCoverage(season.material,low);
   if(referenceTrees&&part==='leaves'){
    // Rigid near leaves can use the same alpha-to-coverage outline as far
    // foliage. WorldAtmosphere selects the original mesh whenever wind bends it.
    applyLeafOutline(season.material,!singleSample);
    const display=new ReferenceLeafDisplay(mesh,true,low?smoothIndices.get(entry.id):undefined);
    leafDisplays.push(display);
   }
   (low?far:meshes).push(mesh);
  }
  // Visual preview replacement retains every original tree collision record.
  for(const p of originalPlants)terrain?.flightSolids.add({x:p.x,z:p.z,bottom:p.y,top:p.y+Math.max(4,(entry.cardCenter?.[1]??8)*1.3*p.scale),radius:.28*p.scale,kind:'tree'});
  const size=entry.cardSize!,center=entry.cardCenter!,a=new T.PlaneGeometry(size,size),b=a.clone().rotateY(Math.PI/2),cards=mergeGeometries([a,b])!;a.dispose();b.dispose();cards.translate(center[0],center[1],center[2]);
  const image=await takeImage();image.colorSpace=T.SRGBColorSpace;
  const cardSeason=seasonalMaterial(new T.MeshBasicMaterial({map:image,alphaTest:.35,side:T.DoubleSide,toneMapped:true}),false,true,entry.id==='pine',month,false,true);cardSeason.material.alphaTest=.35;cardSeason.material.alphaToCoverage=true;seasons.push(cardSeason);
  const card=new T.InstancedMesh(cards,cardSeason.material,plants.length);card.name='Split distant '+entry.id;card.visible=false;
  cards.setAttribute('lodWeight',new T.InstancedBufferAttribute(new Float32Array(plants.length),1).setUsage(T.DynamicDrawUsage));
  plants.forEach((p,i)=>{card.setMatrixAt(i,matrix(p,false,true));card.setColorAt(i,plantTint(p));});card.computeBoundingSphere();scene.add(cacheStaticLocalTransform(card));
  // Both tree sets have fixed authored bounds. The near crown box includes
  // the full wind displacement for both the camera and the directional light.
  const nearVisibility=new TreeInstanceVisibility(meshes,undefined,'near',undefined,true);
  const farVisibility=new TreeInstanceVisibility(far,renderProbe,'far',boundsCounts,true);
  pools.push({id:entry.id,meshes,nearVisibility,far,farVisibility,sourceIndices:new Map(plants.map((p,i)=>[p,i])),sourceIds:new Uint32Array(plants.length),card,plants});
 }
 // Ground cover is a separate, smaller stage. Source LOD2 models and shared
 // texture atlases avoid the provider's multi-million-polygon scatter setup.
 status('Loading rocks, grass and flowers');
 const ground=await loader.loadAsync(base+'groundcover.glb');ground.scene.updateMatrixWorld(true);
 for(const entry of manifest.ground){const source=ground.scene.getObjectByName(entry.id) as T.Mesh;
  if(!source?.isMesh)throw Error('Missing ground-cover variant '+entry.id);
  const mesh=instance(source,natureBudget.high.ground,'Nearby '+entry.id,false);
  pools.push({id:entry.id,meshes:[mesh],nearVisibility:new TreeInstanceVisibility([mesh],undefined,'near'),plants:plan.ground.filter(p=>p.id===entry.id)});
 }
 // Source objects never enter the scene. Pool geometries are the only copies
 // retained; textures and materials stay shared between instances.
 for(const source of [treeSource,ground.scene])source.traverse(o=>{if((o as T.Mesh).isMesh)(o as T.Mesh).geometry.dispose();});
 const cherry=await loadCherry(loader);cherry.scene.name='Peacock Sundial flowering cherry';cherry.scene.position.set(cherryTreeSite.x,cherryTreeSite.y,cherryTreeSite.z);cherry.scene.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true;const m=o.material as T.MeshStandardMaterial;if(/blossom|leaf/.test(m.name))m.side=T.DoubleSide;}});scene.add(cherry.scene);
 const calendar=document.createElement('label');calendar.textContent='Island season';const monthSelect=document.createElement('select');monthSelect.id='season-month';monthSelect.setAttribute('aria-label','Island season month');['January','February','March','April','May','June','July','August','September','October','November','December'].forEach((name,i)=>monthSelect.add(new Option(name,String(i+1))));monthSelect.value=String(month.value);calendar.append(monthSelect);document.querySelector('#settings .settings-body')?.append(calendar);if(!calendar.isConnected)document.getElementById('settings')?.append(calendar);monthSelect.onchange=()=>{manualMonth=Number(monthSelect.value);month.value=manualMonth;localStorage.setItem('belle-season-month',String(manualMonth));lastX=Infinity;};
 const diagnostic=localPerformanceProbe();
 let quality:keyof typeof natureBudget='automatic',lastX=Infinity,lastZ=Infinity,splitDetail=false,lastMonth=-1;
 let tabletFlight=false,ultraDetail=false;
 let lastCards:ReturnType<typeof treeCardRange>=null;
 const stats={boundsCounts,treeVariants:manifest.trees.length,groundVariants:manifest.ground.length,trees:plan.trees.length,ground:plan.ground.length,visibleTrees:0,visibleGround:0,get placementMatrices(){return placementMatrices.diagnostics;}};
 function select(x:number,z:number){
  cherry.scene.visible=Math.hypot(x-cherryTreeSite.x,z-cherryTreeSite.z)<900;
  const cards=treeCardRange(month.value,splitDetail,referenceTrees,!!diagnostic,tabletFlight,ultraDetail);
  const horizon=quality==='smooth'?850:ultraDetail&&!tabletFlight&&!diagnostic?1550:1300;
  const cardHorizon=splitDetail?Infinity:Math.hypot(x-264,z-467)<780?Math.max(horizon,2100):horizon;
  if(Math.hypot(x-lastX,z-lastZ)<NATURE_VIEW_REFRESH_METRES&&lastCards===cards)return;
  if(renderProbe?.active)renderProbe.refresh();
  lastCards=cards;
  lastX=x;lastZ=z;
  const baseBudget=diagnostic?{...natureBudget.smooth,trees:PERF_PROBE_REDUCTIONS.nearTrees,treeRadius:PERF_PROBE_REDUCTIONS.treeRadius,ground:PERF_PROBE_REDUCTIONS.ground,groundRadius:PERF_PROBE_REDUCTIONS.groundRadius}:natureBudget[quality];
  // Keep the existing canopy horizon and use the distant meshes sooner in flight.
  const budget=tabletFlight?{
   trees:Math.min(baseBudget.trees,18),treeRadius:Math.min(baseBudget.treeRadius,60),
   ground:Math.min(baseBudget.ground,240),groundRadius:Math.min(baseBudget.groundRadius,44),
  }:baseBudget;
  const d=(p:Plant)=>(p.x-x)**2+(p.z-z)**2;
  const nearTrees=treeIndex.within(x,z,budget.treeRadius).sort((a,b)=>d(a)-d(b)).slice(0,budget.trees);
  const nearGround=groundIndex.within(x,z,budget.groundRadius*1.65).filter(p=>d(p)<(p.id.startsWith('rock')?budget.groundRadius*1.65:budget.groundRadius)**2).sort((a,b)=>d(a)-d(b)).slice(0,budget.ground);
  const selected=new Set([...nearTrees,...nearGround]);const cutoff=nearTrees.length>=budget.trees?Math.min(budget.treeRadius,Math.sqrt(d(nearTrees[nearTrees.length-1]))):budget.treeRadius;stats.visibleTrees=nearTrees.length;stats.visibleGround=nearGround.length;
  for(const pool of pools){
   const near=pool.plants.filter(p=>selected.has(p));
   for(const mesh of pool.meshes){mesh.count=near.length;near.forEach((p,i)=>{if(mesh.userData.seasonalLeaf)mesh.setMatrixAt(i,matrix(p,false,true));else mesh.setMatrixAt(i,matrix(p));mesh.setColorAt(i,plantTint(p));});uploadInstancePrefix(mesh.instanceMatrix,mesh.count);const weights=mesh.geometry.getAttribute('lodWeight') as T.InstancedBufferAttribute|undefined;if(weights){near.forEach((p,i)=>weights.setX(i,treeBlend(Math.sqrt(d(p)),cutoff)));uploadInstancePrefix(weights,mesh.count);}const canopy=mesh.geometry.getAttribute('canopyDensity') as T.InstancedBufferAttribute|undefined;if(canopy){near.forEach((p,i)=>canopy.setX(i,growth(p).density));uploadInstancePrefix(canopy,mesh.count);}uploadInstancePrefix(mesh.instanceColor,mesh.count);}
   pool.nearVisibility?.capture();
   // Select once per pool so trunks, crowns and stable source IDs share one list.
   if(pool.far){
    const radius=diagnostic?PERF_PROBE_REDUCTIONS.farRange:cards?.end??horizon;
    const sources=pool.plants.filter(p=>d(p)<radius**2&&(!selected.has(p)||treeBlend(Math.sqrt(d(p)),cutoff)<1));
    const selection=reuseNatureInstanceSelection(pool.farSelection,sources,p=>{
     const isNear=selected.has(p);
     if(!cards&&!isNear)return 1;
     const distance=Math.sqrt(d(p));
     const fade=isNear?1-treeBlend(distance,cutoff):1;
     return fade*(cards?1-treeCardWeight(distance,cards,cardHorizon):1);
    });
    if(selection!==pool.farSelection){
     pool.farSelection=selection;
     for(const far of pool.far){
      far.count=sources.length;
      const weights=far.geometry.getAttribute('lodWeight') as T.InstancedBufferAttribute;
      const canopy=far.geometry.getAttribute('canopyDensity') as T.InstancedBufferAttribute|undefined;
      sources.forEach((p,i)=>{
       const placement=farPlacementFor(p);
       far.instanceMatrix.array.set(canopy?placement.crown:placement.trunk,i*16);
       far.instanceColor!.array.set(placement.color,i*3);
       weights.setX(i,selection.weights[i]);
       canopy?.setX(i,placement.density);
      });
      uploadInstancePrefix(weights,far.count);
      uploadInstancePrefix(canopy,far.count);
      uploadInstancePrefix(far.instanceMatrix,far.count);
      uploadInstancePrefix(far.instanceColor,far.count);
     }
     const sourceIds=pool.sourceIds;
     if(sourceIds)for(let i=0;i<sources.length;i++)sourceIds[i]=pool.sourceIndices?.get(sources[i])??0xffffffff;
     if(pool.farVisibility&&renderProbe?.active){
      const start=renderProbe.now();
      pool.farVisibility.capture(sourceIds);
      renderProbe.elapsed('captureCpuMs',start);renderProbe.capture();
     }else pool.farVisibility?.capture(sourceIds);
    }
   }
   if(pool.card){
    pool.card.visible=!!cards;
    if(cards){
     const weights=pool.card.geometry.getAttribute('lodWeight') as T.InstancedBufferAttribute;
     pool.plants.forEach((p,i)=>weights.setX(i,treeCardWeight(Math.sqrt(d(p)),cards,cardHorizon)));
     weights.needsUpdate=true;
    }
   }
  }
 }
 function update(x:number,z:number,night=0,golden=0){
  const liveMonth=scene.userData.detroitLiveMonth;const nextMonth=Number.isInteger(liveMonth)&&liveMonth>=1&&liveMonth<=12?liveMonth:manualMonth;
  if(month.value!==nextMonth){month.value=nextMonth;monthSelect.value=String(nextMonth);}
  const lockSeason=nextMonth===liveMonth;if(monthSelect.disabled!==lockSeason)monthSelect.disabled=lockSeason;
  if(lastMonth!==month.value){lastMonth=month.value;lastX=Infinity;for(const season of seasons)season.update();
   for(const pool of pools)for(const mesh of pool.meshes)if(mesh.userData.seasonalLeaf)mesh.castShadow=month.value>=4&&month.value<=10;
   const look=seasonLook(month.value);cherry.scene.traverse(o=>{if(o instanceof T.Mesh){const name=(o.material as T.Material).name;o.visible=/blossom/i.test(name)?month.value>=3&&month.value<=5:/leaf/i.test(name)?look.density>.25:true;}});
  }
  const warm=Math.max(0,Math.min(1,golden));
  for(const pool of pools)if(pool.card)(pool.card.material as T.MeshBasicMaterial).color.setRGB(1,1-.075*warm,1-.16*warm).multiplyScalar(1-night*.70);
  view.prepare(x,z);
 }
 const view=new NatureViewSelection(select),eye=new T.Vector3(),before=scene.onBeforeRender;
 const shadowVisibility=new TreeShadowVisibility(),cameraVisibility=new TreeCameraVisibility();
 const mapleCasters=pools.find(pool=>pool.id==='maple')?.meshes;
 let mapleReuseInstalled=false;
 scene.onBeforeRender=(...args)=>{before.apply(scene,args);
  const renderer=args[0],target=renderer.getRenderTarget(),xr=renderer.xr.isPresenting;
  if(!mapleReuseInstalled&&mapleCasters?.length){
   // A duplicate 2048² depth + R8 target costs 20 MiB. On Apple tablet
   // Ultra render the same casters directly into the primary PCF map.
   const singleTarget=()=>appleTablet&&ultraDetail;
   installMapleShadowReuse(renderer,scene,mapleCasters,()=>quality==='high'&&!singleTarget(),singleTarget);
   mapleReuseInstalled=true;
  }
  const useCards=!xr&&(singleSample?!target?.samples:!target);
  for(const display of leafDisplays)display.setSingleSample(useCards);
  const selectionStart=renderProbe?.active?renderProbe.now():0;
  const flight=!diagnostic&&args[2].userData.tabletFlightView===true;
  if(tabletFlight!==flight){tabletFlight=flight;lastX=Infinity;}
  args[2].getWorldPosition(eye);view.render(eye.x,eye.z);
  if(renderProbe?.active){renderProbe.pass();renderProbe.elapsed('selectionCpuMs',selectionStart);}
  const cullStart=renderProbe?.active?renderProbe.now():0;
  const hasTreeCasters=pools.some(pool=>pool.far&&pool.nearVisibility?.sourceCount&&pool.meshes.some(mesh=>mesh.castShadow));
  const shadowView=hasTreeCasters&&shadowVisibility.forRender(scene,args[0],args[2]);
  const cameraView=cameraVisibility.read(args[2]);
  for(const pool of pools){
   // The ground-cover pools only receive shadows. Their instance list belongs
   // to the color camera even while the directional light is updating.
   pool.nearVisibility?.render(args[2],pool.far?shadowView:false,cameraView);
   pool.farVisibility?.render(args[2],false,cameraView);
  }
  if(renderProbe?.active)renderProbe.elapsed('cullCpuMs',cullStart);
 };
 return{stats,treeSites:plan.trees as readonly Plant[],update,setSplitDetail(value:boolean){splitDetail=value;},setQuality(value:string,ultra=false){quality=value in natureBudget?value as keyof typeof natureBudget:'automatic';ultraDetail=ultra&&quality==='high';
  for(const display of leafDisplays)display.setSmooth(quality==='smooth');
  lastX=Infinity;}};
}
