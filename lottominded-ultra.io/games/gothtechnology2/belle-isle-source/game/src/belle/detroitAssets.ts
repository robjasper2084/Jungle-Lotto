import {verticalFlightPreview,verticalPrefetchRadius} from './verticalFlightController.ts';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {districts} from './detroitGround.ts';
import {planDetroitProps} from './detroitProps.ts';
import {warmLandmarkPrograms} from './landmarkPrograms.ts';
import {startupResource,warmObjectTextures} from './startupWork.ts';
import {preparationEpoch,assertPreparationEpoch} from './gpuPreparationEpoch.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {FixedSceneryGroup} from './fixedSceneryGroup.ts';
import {ScenePreparationQueue} from './worldPerformancePolicy.ts';
import {JEFFERSON_BUILDING_URL,JEFFERSON_STREET_URL,createJeffersonLoader,disposeJeffersonSource,prepareJeffersonBuildingSkins,prepareJeffersonStreetKit,type JeffersonBuildingSelection} from './jeffersonAssetSkins.ts';
import {JEFFERSON_BUILDING_PLACEMENTS,JEFFERSON_PROP_PLACEMENTS} from './jeffersonPlacements.ts';
import models from './districtModelUrls.ts';
import type {ParkTerrain,Point} from './terrain.ts';

type Building=typeof districts.buildings[number];
const loader=new GLTFLoader();
const jeffersonSnapshots=new WeakMap<T.Scene,()=>unknown>();
/** Read-only review telemetry; no camera/player setters and no frame-loop work. */
export const jeffersonAssetSnapshot=(scene:T.Scene)=>jeffersonSnapshots.get(scene)?.()??null;
type Fit={id:string;x:number;z:number;yaw:number;w:number;d:number;h:number};
export function fitStreetBuilding(b:Building):Fit|undefined {
 const ring=b.points;let longest=0,angle=0,area=0;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],c=ring[(i+1)%ring.length],dx=c[0]-a[0],dz=c[1]-a[1],l=Math.hypot(dx,dz);
  area+=a[0]*c[1]-a[1]*c[0];if(l>longest){angle=Math.atan2(dz,dx);longest=l;}
 }
 const co=Math.cos(angle),si=Math.sin(angle);
 const us=ring.map(([x,z])=>x*co+z*si),vs=ring.map(([x,z])=>-x*si+z*co);
 const u0=Math.min(...us),u1=Math.max(...us),v0=Math.min(...vs),v1=Math.max(...vs);
 const w=u1-u0,d=v1-v0,u=(u0+u1)/2,v=(v0+v1)/2;
 if(Math.min(w,d)<4||Math.max(w,d)>110||Math.abs(area)/(2*w*d)<.89)return;
 return {id:b.id,x:u*co-v*si,z:u*si+v*co,yaw:-angle,w:w*.98,d:d*.98,h:b.height};
}
function matrix(x:number,y:number,z:number,yaw:number,w:number,h:number,d:number){
 const m=new T.Matrix4().makeRotationY(yaw);m.scale(new T.Vector3(w,h,d));m.setPosition(x,y,z);return m;
}
type DistrictBatchObserver=(batch:T.InstancedMesh,placements:readonly T.Matrix4[])=>void;
function instances(stage:T.Group,object:T.Object3D,locations:T.Matrix4[],name:string,maxDistance:number,streetCells?:Map<string,T.Group>,observeBatch?:DistrictBatchObserver){
 const cells=new Map<string,T.Matrix4[]>();
 for(const m of locations){const key=Math.floor(m.elements[12]/240)+','+Math.floor(m.elements[14]/240);
  const group=cells.get(key)??[];group.push(m);cells.set(key,group);}
 const tiles:{mesh:T.Object3D;cx:number;cz:number;range:number}[]=[];
 object.updateMatrixWorld(true);
 object.traverse(o=>{if(!(o instanceof T.Mesh))return;
  for(const [key,transforms] of cells){
   const batch=new T.InstancedMesh(o.geometry,o.material,transforms.length),combined=new T.Matrix4();
   transforms.forEach((m,i)=>batch.setMatrixAt(i,combined.multiplyMatrices(m,o.matrixWorld)));
   batch.computeBoundingSphere();batch.name=name;batch.receiveShadow=true;cacheStaticLocalTransform(batch);
   if(streetCells){
    // Every material of every facade in this cell has the same visibility.
    // Keep them together so the renderer can skip the entire block at once.
    let cell=streetCells.get(key);
    if(!cell){
     const [ix,iz]=key.split(',').map(Number);
     cell=cacheStaticLocalTransform(new T.Group());cell.name='Detroit street block '+key;
     streetCells.set(key,cell);stage.add(cell);tiles.push({mesh:cell,cx:(ix+.5)*240,cz:(iz+.5)*240,range:maxDistance});
    }
    cell.add(batch);
   }else{
    stage.add(batch);
    const bs=batch.boundingSphere!;tiles.push({mesh:batch,cx:bs.center.x,cz:bs.center.z,range:maxDistance+bs.radius});
   }
    observeBatch?.(batch,transforms);
  }
 });
 return tiles;
}
/** District meshes have fixed placements. All tiles keep their original distance
 * test. A completely out-of-range pack can leave the scene until one tile
 * reenters, avoiding traversal of hundreds of hidden meshes each frame. */
export function updateDistrictPack(scene:T.Scene,stage:T.Group,tiles:ReturnType<typeof instances>,x:number,z:number){
 let visible=false;
 for(const tile of tiles){
  tile.mesh.visible=Math.hypot(x-tile.cx,z-tile.cz)<tile.range;
  if(tile.mesh.visible)visible=true;
 }
 if(visible&&!stage.parent)scene.add(stage);
 else if(!visible&&stage.parent===scene)stage.removeFromParent();
}

/** An assigned batch can reuse a shared cell or live inside a detached pack. */
export function districtBatchVisible(scene:T.Scene,batch:T.InstancedMesh):boolean{
 if(batch.count===0)return false;
 for(let object:T.Object3D|null=batch;object;object=object.parent){
  if(!object.visible)return false;
  if(object===scene)return true;
 }
 return false;
}

export function streetVariantFits(fits:readonly Fit[],variant:number,excluded:ReadonlySet<string>=new Set()):Fit[]{
 return fits.filter((p,n)=>n%4===variant&&!excluded.has(p.id));
}
export function streamDetroitArt(scene:T.Scene,renderer:T.WebGLRenderer,terrain:ParkTerrain,fits:Fit[],updateStreetProxies:(x:number,z:number)=>void,architecturalProxies:Map<string,T.Mesh>,excluded:ReadonlySet<string>=new Set(),readStreetProxyVisibility:(buildingId:string)=>boolean|null=()=>null,preparation=new ScenePreparationQueue(),tabletLand=false){
 const packs:{stage:T.Group;tiles:ReturnType<typeof instances>}[]=[];
 // An explicit view now awaits these formerly background requests. Use the
 // existing optional-landmark asset budget and dispose late, unpublished data.
 // Capture each request's GPU lifetime so context loss cannot revive it.
 function loadModel(url:string,epoch=preparationEpoch(renderer)){
  assertPreparationEpoch(renderer,epoch);
  return startupResource(loader.loadAsync(url),45_000,'Detroit district model',
   ({scene:source})=>disposeJeffersonSource(source),epoch);
 }
 // Decode the two nested kits while the rider is being fitted. Only their
 // normal consumers deduplicate sources, fit geometry, upload and publish.
 // The staged models are never reused across a context reset.
 const kits=new Map<string,()=>ReturnType<typeof loadModel>>();
 const jeffersonLoader=createJeffersonLoader({loadAsync:url=>{
  const take=kits.get(url);
  return take?take():loadModel(url);
 }});
 function stageBridgeKits(includeApproach=false){
  if(!tabletLand||!jeffersonEnabled||kits.size||started.size)return;
  const epoch=preparationEpoch(renderer);
  if(epoch.aborted)return;
  const urls=[JEFFERSON_STREET_URL,JEFFERSON_BUILDING_URL];
  if(includeApproach)urls.push(models['detroit-scenery'],models['street-at-sunset']);
  for(const url of urls){
   const pending=loadModel(url,epoch);
   const take=()=>{
    epoch.removeEventListener('abort',discard);
    kits.delete(url);
    return pending;
   };
   const discard=()=>{
    if(kits.get(url)===take)void take().then(({scene})=>disposeJeffersonSource(scene),()=>{});
   };
   kits.set(url,take);
   epoch.addEventListener('abort',discard,{once:true});
   // An early transfer failure still gets the normal request on demand.
   void pending.catch(discard);
  }
 }
 const jeffersonEnabled=(import.meta as ImportMeta & {env?:Record<string,string|undefined>}).env?.VITE_JEFFERSON_ASSET_SKINS!=='0';
 const state={enabled:jeffersonEnabled,buildings:jeffersonEnabled?'waiting':'disabled',props:jeffersonEnabled?'waiting':'disabled',errors:[] as string[]};
 type JeffersonBatch={mesh:T.InstancedMesh;buildingIds:readonly string[]};
 const jeffersonBatches:JeffersonBatch[]=[],propTiles:{object:T.Object3D;x:number;z:number}[]=[];
 const problem=(part:'buildings'|'props',error:unknown)=>{state[part]='fallback';state.errors.push(part+': '+String(error));if(state.errors.length>8)state.errors.shift();};
 jeffersonSnapshots.set(scene,()=>{
  const visible=jeffersonBatches.filter(({mesh})=>districtBatchVisible(scene,mesh));
  return {...state,errors:[...state.errors],assignmentIds:JEFFERSON_BUILDING_PLACEMENTS.map(p=>p.buildingId),
   visibleBuildingBatches:visible.length,
  fittedBuildings:JEFFERSON_BUILDING_PLACEMENTS.map(p=>{
   const fit=fits.find(f=>f.id===p.buildingId),building=districts.buildings.find(b=>b.id===p.buildingId);
    return {id:p.buildingId,prototype:p.prototype,fit:fit?{...fit}:undefined,baseY:building?terrain.height(...building.points[0]):null,
     proxyVisible:readStreetProxyVisibility(p.buildingId),visibleBatches:visible.filter(batch=>batch.buildingIds.includes(p.buildingId)).length};
   }),propsVisible:propTiles.filter(p=>p.object.visible).map(p=>p.object.name)};
 });
 const started=new Set<string>(),pending=new Map<string,Promise<void>>(),retry=new Map<string,number>();
 let lastX=Infinity,lastZ=Infinity,streetsReady=false,lastFlightY=0,lastAllowsRequests=true;
 const verticalPreview=typeof window!=='undefined'&&verticalFlightPreview(window.location.search);
 // Keep the map proxies visible until an entire pack is prepared against the
 // active lights. Only register its tiles after upload and program reflection.
 type Cell=ReturnType<typeof instances>[number];
 type PublishPack=(()=>void)&{abort?:()=>void;streetCells?:Cell[]};
 // GPU prefetch only. All cells retain their original meshes, materials,
 // shader linkage and drawing distance even on an instant teleport.
 const coldCells=new Set<Cell>(),uploading=new Set<Promise<unknown>>();
 const approaching=(tile:Cell,x:number,z:number)=>
  Math.hypot(x-tile.cx,z-tile.cz)<tile.range+160;
 type PreparePack=(pack:T.Group,stage:T.Group,camera:T.Camera)=>PublishPack|Promise<PublishPack>;
 function load(url:string,camera:T.Camera,prepare:PreparePack,Stage:new()=>T.Group=T.Group){
  if(started.has(url)||performance.now()<(retry.get(url)??0))return;
  const epoch=preparationEpoch(renderer);if(epoch.aborted)return;
  retry.delete(url);started.add(url);
  const task=(kits.get(url)?.()??loadModel(url,epoch)).then(({scene:pack})=>{
   return preparation.run(async()=>{
    const stage=new Stage();let publish:PublishPack|undefined;
    // Only unpublished, newly owned resources are released. Existing district
    // packs and shared live instances are never disposed by this transaction.
    const dispose=()=>{
     stage.removeFromParent();
     stage.traverse(object=>{if(object instanceof T.InstancedMesh)object.dispose();});
     try{publish?.abort?.();}finally{disposeJeffersonSource(pack);}
    };
    try{
     assertPreparationEpoch(renderer,epoch);
     publish=await prepare(pack,stage,camera);
     assertPreparationEpoch(renderer,epoch);
     if(publish.streetCells){
      for(const tile of publish.streetCells){
       if(approaching(tile,camera.position.x,camera.position.z)||approaching(tile,terrain.map.spawn.x,terrain.map.spawn.z))
        await warmObjectTextures(renderer,tile.mesh,epoch);
      }
     }else{
      await warmObjectTextures(renderer,stage,epoch);
     }
     await warmLandmarkPrograms(renderer,stage,camera,scene);
     assertPreparationEpoch(renderer,epoch);
     // A context loss between readiness and the next frame must not publish
     // a pack prepared with stale GL resources or hide its original proxy.
     const cancelReady=()=>{if(!ready.delete(stage))return;started.delete(url);dispose();lastX=Infinity;};
     ready.set(stage,()=>{epoch.removeEventListener('abort',cancelReady);publish!();});
     epoch.addEventListener('abort',cancelReady,{once:true});
    }catch(error){dispose();throw error;}
    lastX=Infinity;
   });
  }).catch(error=>{
   started.delete(url);
   retry.set(url,performance.now()+15000);
   console.warn('District art unavailable',url,error);
  }).finally(()=>{pending.delete(url);lastX=Infinity;});
  pending.set(url,task);
 }
 const ready=new Map<T.Group,()=>void>();
 async function prepareStreets(pack:T.Group,stage:T.Group):Promise<PublishPack>{
  const batches:ReturnType<typeof instances>=[];
  const selectedBatches:JeffersonBatch[]=[];
  if(jeffersonEnabled)state.buildings='preparing';
  let selection:JeffersonBuildingSelection|undefined;
  // Empty/disabled allowlists make no request. A failed skin pack leaves the
  // entire original street pack available; no partial ID selection is published.
  try{selection=await prepareJeffersonBuildingSkins(fits,jeffersonLoader,{enabled:jeffersonEnabled,assignments:JEFFERSON_BUILDING_PLACEMENTS,footprints:districts.buildings});}
  catch(error){problem('buildings',error);console.warn('Jefferson skin pack unavailable; keeping original street art',error);}
  try{
   const cells=new Map<string,T.Group>();
   const styledIds=new Set([...excluded,...(selection?.byBuildingId.keys()??[])]);
   for(let i=0;i<4;i++){
    const prototype=pack.getObjectByName('SunsetBlock'+(i+1));if(!prototype)throw Error('Missing Sunset block');
    // Keep the original index-to-variant mapping when removing selected IDs.
    const group=streetVariantFits(fits,i,styledIds)
     .map(p=>matrix(p.x,terrain.height(p.x,p.z)-.05,p.z,p.yaw,p.w,p.h,p.d));
    batches.push(...instances(stage,prototype,group,'Street at Sunset · city blocks',405,cells));
   }
   if(selection){
    for(const prototype of new Set(selection.byBuildingId.values())){
     const buildingByPlacement=new Map<T.Matrix4,string>();
     const group=fits.filter(fit=>selection!.byBuildingId.get(fit.id)===prototype).map(p=>{
      const assignment=JEFFERSON_BUILDING_PLACEMENTS.find(a=>a.buildingId===p.id)!;
      const original=districts.buildings.find(b=>b.id===p.id)!;
      // Assigned geometry is anchored to the unchanged mapped collider base.
      const placement=matrix(p.x,terrain.height(...original.points[0]),p.z,p.yaw+(assignment.yawOffset??0),p.w,p.h,p.d);
      buildingByPlacement.set(placement,p.id);
      return placement;
     });
     batches.push(...instances(stage,prototype,group,'Jefferson · '+prototype.name,405,cells,(mesh,placements)=>{
      selectedBatches.push({mesh,buildingIds:placements.map(placement=>buildingByPlacement.get(placement)!)});
     }));
    }
   }
   }catch(error){selection?.dispose();jeffersonBatches.length=0;throw error;}
  // Publish the complete geometry and switch proxies in one transaction.
   const publish:PublishPack=()=>{
    packs.push({stage,tiles:batches});jeffersonBatches.push(...selectedBatches);streetsReady=true;
    if(selection)state.buildings='published';
    if(publish.streetCells)for(const tile of batches)if(!approaching(tile,terrain.map.spawn.x,terrain.map.spawn.z))coldCells.add(tile);
   };
   if(tabletLand)publish.streetCells=batches;
   publish.abort=()=>{selection?.dispose();jeffersonBatches.length=0;if(jeffersonEnabled)state.buildings='fallback';};
  return publish;
 }
 async function prepareProps(pack:T.Group,stage:T.Group,camera:T.Camera):Promise<PublishPack>{
  const batches:ReturnType<typeof instances>=[];
  for(const [name,items] of planDetroitProps(terrain)){
   const positions=items.map(p=>matrix(p.x,terrain.height(p.x,p.z),p.z,p.yaw,p.scale,p.scale,p.scale));
   const proto=pack.getObjectByName(name+'__LOD0');if(!proto)throw Error('Missing scenery '+name);
   batches.push(...instances(stage,proto,positions,name,name==='CityFacade'?650:140));
  }
  let streetKit:Awaited<ReturnType<typeof prepareJeffersonStreetKit>>;
  if(jeffersonEnabled)state.props='preparing';
  try{streetKit=await prepareJeffersonStreetKit({enabled:jeffersonEnabled,placements:JEFFERSON_PROP_PLACEMENTS,loader:jeffersonLoader,scene,camera,ground:terrain,
   roads:[...terrain.map.roads,...districts.roads],warmTextures:group=>warmObjectTextures(renderer,group),
   warmPrograms:(group,view,world)=>warmLandmarkPrograms(renderer,group,view,world)});
  }catch(error){problem('props',error);console.warn('Jefferson street details unavailable; keeping original scenery',error);}
  const publish:PublishPack=()=>{
   packs.push({stage,tiles:batches});
   if(streetKit){streetKit.publish();state.props='published';for(const object of streetKit.group.children)propTiles.push({object,x:object.position.x,z:object.position.z});}
  };
  publish.abort=()=>{streetKit?.dispose();if(jeffersonEnabled)state.props='fallback';};
  return publish;
 }
 function requestAt(x:number,z:number,camera:T.Camera,radius:number){
  // Begin on the bridge between the island landing and the mainland.
  if(x<520)load(models['street-at-sunset'],camera,prepareStreets,FixedSceneryGroup);
  load(models['detroit-scenery'],camera,prepareProps,FixedSceneryGroup);
  const loadLandmark=(p:(typeof districts.models)[number])=>{
   load(models[p.asset],camera,(object,stage)=>{
    object.position.set(p.point[0],terrain.height(...p.point),p.point[1]);
    object.rotation.y=p.yaw;object.scale.setScalar(p.scale);object.name=p.asset;
    stage.add(object);
    return ()=>{
     const proxy=architecturalProxies.get(p.asset);
     if(proxy)proxy.visible=false;
    };
   });
  };
  for(const p of districts.models)if(Math.hypot(p.point[0]-x,p.point[1]-z)<(p.asset==='elmwood-chapel'?270:350))loadLandmark(p);
  // Required mapped requests always take priority over speculative altitude
  // loads. Start one extra request only when no district load/preparation is pending.
  if(radius>0&&pending.size===0){
   const candidate=districts.models.filter(p=>!started.has(models[p.asset])&&performance.now()>=(retry.get(models[p.asset])??0))
    .map(p=>({p,distance:Math.hypot(p.point[0]-x,p.point[1]-z)}))
    .filter(v=>v.distance<radius).sort((a,b)=>a.distance-b.distance)[0];
   if(candidate)loadLandmark(candidate.p);
  }
 }
 function publishAt(x:number,z:number){
  for(const [stage,publish] of ready){scene.add(stage);publish();}
  ready.clear();
  for(const cell of coldCells)if(approaching(cell,x,z)){
   coldCells.delete(cell);
   const epoch=preparationEpoch(renderer);
   const task=preparation.run(()=>warmObjectTextures(renderer,cell.mesh,epoch)).catch(()=>{
    if(!epoch.aborted)coldCells.add(cell);
   }).finally(()=>uploading.delete(task));
   uploading.add(task);
  }
  if(streetsReady)updateStreetProxies(x,z);
  for(const {stage,tiles} of packs)updateDistrictPack(scene,stage,tiles,x,z);
  for(const p of propTiles)p.object.visible=Math.hypot(x-p.x,z-p.z)<140;
 }
 const update=(x:number,z:number,camera:T.Camera,allowRequests=true)=>{
  const radius=verticalPreview?verticalPrefetchRadius(camera.position.y):0;
  const verticalRefresh=radius>0&&Math.abs(camera.position.y-lastFlightY)>=32;
  if(!verticalRefresh&&!(allowRequests&&!lastAllowsRequests)&&Math.hypot(x-lastX,z-lastZ)<16&&Math.min(...retry.values())>performance.now())return;
  lastX=x;lastZ=z;lastFlightY=camera.position.y;lastAllowsRequests=allowRequests;
  if(allowRequests)requestAt(x,z,camera,radius);
  publishAt(x,z);
 };
 return Object.assign(update,{
  stageBridgeKits,
  async prepareAt(x:number,z:number,camera:T.Camera){
   update(x,z,camera);
   // A download may not have reached the GPU lane yet. Own its entire task,
   // including nested Jefferson preparations, before the strict view fence.
   // Keep normal retries/fallbacks and do not dispatch speculative follow-ups
   // while publishing this already-requested view.
   while(pending.size)await Promise.all(pending.values());
   publishAt(x,z);
   if(uploading.size)await Promise.all(uploading);
  }
 });
}
