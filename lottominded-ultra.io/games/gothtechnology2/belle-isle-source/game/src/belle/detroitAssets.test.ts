import test,{type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js';
import {districtBatchVisible,jeffersonAssetSnapshot,streamDetroitArt,updateDistrictPack} from './detroitAssets.ts';
import {districtTileBatch} from './detroitScene.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {createDistrictProxyObserver} from './districtProxyVisibility.ts';
import {ScenePreparationQueue} from './worldPerformancePolicy.ts';
import {JEFFERSON_BUILDING_SOURCE_AUDIT,JEFFERSON_BUILDING_PLACEMENTS} from './jeffersonPlacements.ts';
import {JEFFERSON_BUILDING_URL,JEFFERSON_STREET_URL,JEFFERSON_STREET_PROTOTYPES} from './jeffersonAssetSkins.ts';
import models from './districtModelUrls.ts';
import type {ParkTerrain} from './terrain.ts';

test('Jefferson telemetry follows the original proxy observer and retains unknown state',()=>{
 const scene=new T.Scene(),visibility=new Map<string,boolean|null>([['detroit-38139',false],['886253052',true]]);
 streamDetroitArt(scene,{} as T.WebGLRenderer,{height:()=>2} as unknown as ParkTerrain,[],()=>{},new Map(),new Set(),id=>visibility.get(id)??null);
 const read=()=>((jeffersonAssetSnapshot(scene) as {fittedBuildings:{id:string;proxyVisible:boolean|null}[]}).fittedBuildings)
  .map(({id,proxyVisible})=>[id,proxyVisible]);
 assert.deepEqual(read(),[['detroit-38139',false],['886253052',true]]);
 visibility.set('detroit-38139',true);visibility.set('886253052',null);
 assert.deepEqual(read(),[['detroit-38139',true],['886253052',null]]);
});

function observedProxies(multi:boolean){
 const scene=new T.Scene(),root=new T.Group(),material=new T.MeshStandardMaterial();
 scene.add(root);
 const observer=createDistrictProxyObserver(scene,new Set(['a','b','c','missing']));
 const build=districtTileBatch(root,material,'observed originals',multi,240);
 for(const [id,x] of [['a',10],['b',20],['c',490],['unreviewed',30]] as const){
  observer.register(id,build.add([x,5],new T.BoxGeometry(3,5,2).translate(x,3,5)));
 }
 assert.equal(observer.read('a'),null,'Membership without a constructed handle is unknown');
 const handles=new Map<string,{object:T.Mesh;instanceId?:number}>();
 const update=build.finish(undefined,(key,object,instanceId)=>{
  handles.set(key,{object,instanceId});observer.observeTile(key,object,instanceId);
 });
 const set=(key:string,visible:boolean)=>{
  const {object,instanceId}=handles.get(key)!;
  if(object instanceof T.BatchedMesh)object.setVisibleAt(instanceId!,visible);
  else object.visible=visible;
 };
 return {scene,root,observer,handles,update,set};
}

for(const multi of [false,true]){
 test(`original proxy observer follows live ${multi?'multidraw':'ordinary'} tiles and shared membership`,()=>{
  const {observer,update,set}=observedProxies(multi);
  assert.equal(observer.read('missing'),null);
  assert.equal(observer.read('unreviewed'),null,'An unreviewed building sharing a tracked tile is not registered');
  assert.deepEqual(['a','b','c'].map(observer.read),[true,true,true]);
  update(120,120);
  assert.deepEqual(['a','b','c'].map(observer.read),[false,false,true]);
  // No position change: observations must follow the actual flags, not repeat
  // the distance formula or infer proxy state from replacement publication.
  set('0,0',true);set('2,0',false);
  assert.deepEqual(['a','b','c'].map(observer.read),[true,true,false]);
  for(const [x,visible] of [[524.999,false],[525,true],[525.001,true]] as const){
   update(x,120);assert.equal(observer.read('a'),visible,'The original >=405m boundary remains exact');
  }
 });

 test(`original proxy observer checks ${multi?'multidraw':'ordinary'} object parents and exact scene`,()=>{
  const {scene,root,observer,handles}=observedProxies(multi),object=handles.get('0,0')!.object;
  root.visible=false;assert.equal(observer.read('a'),false);
  root.visible=true;object.visible=false;assert.equal(observer.read('a'),false);
  object.visible=true;scene.visible=false;assert.equal(observer.read('a'),false);
  scene.visible=true;root.removeFromParent();assert.equal(observer.read('a'),false);
  new T.Scene().add(root);assert.equal(observer.read('a'),false);
  scene.add(root);assert.equal(observer.read('a'),true);
  const geometry=object.geometry;
  object.geometry=new T.BoxGeometry();assert.equal(observer.read('a'),null,'Replacement geometry loses the original handle evidence');
  object.geometry=geometry;assert.equal(observer.read('a'),true);
 });
}

test('original proxy observer uses returned instance IDs and rejects deleted, reassigned and invalid instances',()=>{
 const scene=new T.Scene(),batch=new T.BatchedMesh(3,48,72,new T.MeshStandardMaterial());
 scene.add(batch);
 const firstGeometry=batch.addGeometry(new T.BoxGeometry()),targetGeometry=batch.addGeometry(new T.BoxGeometry(2,2,2));
 const first=batch.addInstance(firstGeometry),target=batch.addInstance(targetGeometry);
 assert.notEqual(first,target);
 const observer=createDistrictProxyObserver(scene,new Set(['target']));
 observer.register('target','tile');observer.observeTile('tile',batch,target);
 batch.setVisibleAt(first,false);assert.equal(observer.read('target'),true);
 batch.setVisibleAt(target,false);assert.equal(observer.read('target'),false);
 batch.deleteInstance(target);
 const sameGeometryReuse=batch.addInstance(targetGeometry);
 assert.equal(sameGeometryReuse,target);
 assert.equal(observer.read('target'),null,'Same ID and geometry recycled between observations is a different native record');
 observer.observeTile('tile',batch,sameGeometryReuse);
 batch.setVisibleAt(target,true);batch.visible=false;batch.deleteInstance(target);
 assert.equal(observer.read('target'),null,'A hidden parent must not conceal an invalid/deleted instance');
 batch.visible=true;
 const recycled=batch.addInstance(firstGeometry);
 assert.equal(recycled,target);
 assert.equal(observer.read('target'),null,'Reusing the numeric ID for different geometry does not restore evidence');
 for(const invalid of [undefined,-1,NaN,.5,100]){
  observer.observeTile('tile',batch,invalid);
  assert.equal(observer.read('target'),null);
 }
});

test('proxy observer rejects missing or accessor-based native instance evidence without invoking accessors',()=>{
 const scene=new T.Scene(),batch=new T.BatchedMesh(1,24,36,new T.MeshStandardMaterial());
 scene.add(batch);
 const id=batch.addInstance(batch.addGeometry(new T.BoxGeometry()));
 const observer=createDistrictProxyObserver(scene,new Set(['target']));
 observer.register('target','tile');observer.observeTile('tile',batch,id);
 const instances=Object.getOwnPropertyDescriptor(batch,'_instanceInfo')!.value as object[];
 const record=Object.getOwnPropertyDescriptor(instances,String(id))!.value as object;
 let accessorCalls=0;
 for(const [object,key] of [[batch,'_instanceInfo'],[instances,String(id)],[record,'active'],[record,'visible'],[record,'geometryIndex']] as const){
  const original=Object.getOwnPropertyDescriptor(object,key)!;
  Object.defineProperty(object,key,{configurable:true,get(){accessorCalls++;return original.value;}});
  assert.equal(observer.read('target'),null);
  const unqualified=createDistrictProxyObserver(scene,new Set(['target']));
  unqualified.register('target','tile');unqualified.observeTile('tile',batch,id);
  assert.equal(unqualified.read('target'),null);
  assert.equal(accessorCalls,0);
  Object.defineProperty(object,key,original);
 }
 const descriptor=Object.getOwnPropertyDescriptor(instances,String(id))!;
 for(const value of [undefined,{active:true},{...record}]){
  Object.defineProperty(instances,String(id),{...descriptor,value});
  assert.equal(observer.read('target'),null,'Missing/unknown/replacement records cannot certify the captured original');
 }
 Object.defineProperty(instances,String(id),descriptor);
 const listDescriptor=Object.getOwnPropertyDescriptor(batch,'_instanceInfo')!;
 for(const value of [undefined,{},[record]]){
  Object.defineProperty(batch,'_instanceInfo',{...listDescriptor,value});
  assert.equal(observer.read('target'),null,'Unknown or replaced native storage cannot certify the captured original');
 }
 Object.defineProperty(batch,'_instanceInfo',listDescriptor);
 assert.equal(observer.read('target'),true);
});

function renderState(mesh:T.Mesh){
 const geometry=mesh.geometry,attributes=Object.entries(geometry.attributes).map(([name,value])=>{
  const attribute=value as T.BufferAttribute;
  return {name,array:Array.from(attribute.array),version:attribute.version,normalized:attribute.normalized};
 });
 const internals=mesh as unknown as Record<string,unknown>;
 const textures=['_matricesTexture','_colorsTexture','_indirectTexture'].map(key=>{
  const texture=internals[key];
  if(!(texture instanceof T.Texture))return {key,texture};
  const image=texture.image as {data?:ArrayLike<number>};
  return {key,id:texture.id,version:texture.version,sourceVersion:texture.source.version,data:image?.data?Array.from(image.data):null};
 });
 return {geometry:geometry.uuid,attributes,index:geometry.index?Array.from(geometry.index.array):null,
  indexVersion:geometry.index?.version,drawRange:{...geometry.drawRange},matrix:mesh.matrix.toArray(),matrixWorld:mesh.matrixWorld.toArray(),
  visible:mesh.visible,parent:mesh.parent?.uuid,matrixAutoUpdate:mesh.matrixAutoUpdate,matrixWorldNeedsUpdate:mesh.matrixWorldNeedsUpdate,
  materials:(Array.isArray(mesh.material)?mesh.material:[mesh.material]).map(m=>({uuid:m.uuid,version:m.version,visible:m.visible,side:m.side,opacity:m.opacity})),
  textures,visibilityChanged:internals._visibilityChanged};
}

test('proxy registration and repeated observations do not mutate render or upload state',()=>{
 for(const multi of [false,true]){
  const scene=new T.Scene(),parent=new T.Group(),material=new T.MeshStandardMaterial(),geometry=new T.BoxGeometry();
  scene.add(parent);
  let mesh:T.Mesh,instanceId:number|undefined;
  if(multi){
   const batch=new T.BatchedMesh(1,24,36,material);instanceId=batch.addInstance(batch.addGeometry(geometry));
   (batch as unknown as {_visibilityChanged:boolean})._visibilityChanged=false;
   mesh=batch;
  }else mesh=new T.Mesh(geometry,material);
  parent.add(mesh);scene.updateMatrixWorld(true);
  const before=renderState(mesh),observer=createDistrictProxyObserver(scene,new Set(['target']));
  observer.register('target','tile');observer.observeTile('tile',mesh,instanceId);
  for(let i=0;i<1000;i++)assert.equal(observer.read('target'),true);
  assert.deepEqual(renderState(mesh),before);
  assert.equal(mesh.material,material);assert.equal(parent.visible,true);assert.equal(scene.visible,true);
 }
});

test('district multi-draw retains native tile geometry, pavement samples and visibility thresholds',()=>{
 const material=new T.MeshStandardMaterial();
 const make=(multi:boolean)=>{
  const root=new T.Group(),build=districtTileBatch(root,material,'district',multi,240);
  for(const x of [10,20,490])build.add([x,5],new T.BoxGeometry(3,5,2).translate(x,3,5));
  const tiles:T.BufferGeometry[]=[];
  const update=build.finish(g=>tiles.push(g));
  return {root,tiles,update};
 };
 const native=make(false),combined=make(true);
 const batch=combined.root.children[0] as T.BatchedMesh;
 assert(batch.isBatchedMesh&&batch.perObjectFrustumCulled&&batch.receiveShadow);
 assert.equal(batch.material,material);
 for(let i=0;i<native.tiles.length;i++){
  const reference=native.tiles[i],range=batch.getGeometryRangeAt(i);
  assert(range);
  for(const attribute of ['position','normal','uv']){
   const src=reference.getAttribute(attribute),dst=batch.geometry.getAttribute(attribute);
   for(let j=0;j<src.count;j++)for(let k=0;k<src.itemSize;k++)
    assert.equal(dst.getComponent(range.vertexStart+j,k),src.getComponent(j,k));
  }
  for(let j=0;j<reference.index!.count;j++)
   assert.equal(batch.geometry.index!.getX(range.indexStart+j)-range.vertexStart,reference.index!.getX(j));
 }
 for(const x of [120,525,600,1200]){
  native.update(x,120);combined.update(x,120);
  native.root.children.forEach((mesh,i)=>assert.equal(batch.getVisibleAt(i),mesh.visible));
 }
});

test('a streamed district pack detaches only when every tile is out of range',()=>{
 const scene=new T.Scene(),stage=new T.Group();
 const tiles=[0,40].map(cx=>{
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),1);
  stage.add(cacheStaticLocalTransform(mesh));
  return {mesh,cx,cz:0,range:30};
 });
 scene.add(stage);
 let adds=0,removals=0;
 scene.addEventListener('childadded',()=>{adds++;});
 scene.addEventListener('childremoved',()=>{removals++;});
 for(const x of [10,20,70,100,39,20,-31,0]){
  updateDistrictPack(scene,stage,tiles,x,0);
  const visible=tiles.map(tile=>Math.abs(x-tile.cx)<tile.range);
  assert.deepEqual(tiles.map(tile=>tile.mesh.visible),visible);
  assert.equal(stage.parent===scene,visible.some(Boolean));
 }
 assert.equal(adds,2);
 assert.equal(removals,2);
 scene.position.set(18,2,-4);scene.updateMatrixWorld(true);
 for(const tile of tiles)assert.deepEqual(tile.mesh.matrixWorld.elements,scene.matrixWorld.elements);
});

test('assigned building visibility follows its shared cell and detachable pack',()=>{
 const scene=new T.Scene(),stage=new T.Group(),sharedCell=new T.Group();
 const batch=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),1);
 scene.add(stage);stage.add(sharedCell);sharedCell.add(batch);
 assert.equal(districtBatchVisible(scene,batch),true);
 sharedCell.visible=false;
 assert.equal(districtBatchVisible(scene,batch),false);
 sharedCell.visible=true;stage.removeFromParent();
 assert.equal(districtBatchVisible(scene,batch),false);
 scene.add(stage);batch.count=0;
 assert.equal(districtBatchVisible(scene,batch),false);
});

const nextTask=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
function deferred<T>(){
 let resolve!:(value:T)=>void,reject!:(reason:unknown)=>void;
 const promise=new Promise<T>((done,fail)=>{resolve=done;reject=fail;});
 return {promise,resolve,reject};
}
function districtPreparationFixture(t:TestContext,{holdDownloads=false,holdUrls=[] as readonly string[],tabletLand=false}={}){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),canvas=new EventTarget();
 camera.position.set(209.8698,8,369.5784);
 const requests:string[]=[],events:string[]=[],warnings:unknown[][]=[];
 const downloads=new Map<string,ReturnType<typeof deferred<GLTF>>>();
 const textures:T.Texture[]=[],sources:T.Group[]=[];
 let inLane=0;
 class OwnedQueue extends ScenePreparationQueue{
  override run<A>(prepare:()=>Promise<A>):Promise<A>{return super.run(async()=>{inLane++;try{return await prepare();}finally{inLane--;}});}
 }
 const preparation=new OwnedQueue();
 const fits=[{id:'fixture',x:209.8698,z:369.5784,yaw:0,w:12,h:8,d:10},
  ...JEFFERSON_BUILDING_SOURCE_AUDIT.map(({buildingId,fit})=>({id:buildingId,...fit}))];
 const terrain={height:()=>2,land:()=>true,obstructed:()=>false,map:{roads:[],areas:[],spawn:{x:0,z:0}}} as unknown as ParkTerrain;
 const proxy=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());proxy.name='original proxy';scene.add(proxy);
 function model(url:string):GLTF{
  const source=new T.Group();source.name=url;sources.push(source);
  const add=(name:string,width=1,height=1,depth=1)=>{
   const texture=new T.DataTexture(new Uint8Array([41,97,163,255]),1,1);texture.name=url+'#'+name;texture.needsUpdate=true;textures.push(texture);
   const root=new T.Group();root.name=name;
   root.add(new T.Mesh(new T.BoxGeometry(width,height,depth).translate(0,height/2,0),new T.MeshStandardMaterial({map:texture})));
   source.add(root);return root;
  };
  if(url===models['street-at-sunset'])for(let i=1;i<=4;i++)add('SunsetBlock'+i);
  else if(url===models['detroit-scenery'])for(const name of ['ParkBin','GrassTuft','Wildflower','CityFacade','Gull','Driftwood'])add(name+'__LOD0');
  else if(url===JEFFERSON_BUILDING_URL)for(const placement of JEFFERSON_BUILDING_PLACEMENTS){
   const fit=fits.find(fit=>fit.id===placement.buildingId)!;
   const root=add(placement.prototype,.02,1,.02);
   root.userData={jeffersonBuildingId:fit.id,jeffersonFit:{...fit}};
  }
  else if(url===JEFFERSON_STREET_URL)for(const name of JEFFERSON_STREET_PROTOTYPES)add(name,.02,.1,.02);
  else add('mapped district landmark');
  return {scene:source,scenes:[source],animations:[],cameras:[],asset:{version:'2.0'},userData:{},parser:{json:{},associations:new Map()}} as unknown as GLTF;
 }
 t.mock.method(GLTFLoader.prototype,'loadAsync',(url:string)=>{
  requests.push(url);
  if((holdDownloads&&(url===models['street-at-sunset']||url===models['detroit-scenery']))||holdUrls.includes(url)){
   const load=deferred<GLTF>();downloads.set(url,load);return load.promise;
  }
  return Promise.resolve(model(url));
 });
 t.mock.method(console,'warn',(...args:unknown[])=>warnings.push(args));
 const gl={isContextLost:()=>false,getExtension:()=>null};
 const renderer={domElement:canvas,getContext:()=>gl,
  initTexture(texture:T.Texture){assert.equal(inLane,1,'Every texture upload belongs to the shared preparation lane');events.push('texture:'+texture.name);},
  compile(){assert.equal(inLane,1,'Nested and outer program preparation use the same lane');events.push('compile');return new Set<T.Material>();},
 } as unknown as T.WebGLRenderer;
 const update=streamDetroitArt(scene,renderer,terrain,fits,()=>{proxy.visible=false;},new Map(),new Set(),()=>proxy.visible,preparation,tabletLand);
 const resolve=(url:string)=>{const load=downloads.get(url);assert(load,'The existing load must be requested');const value=model(url);load.resolve(value);return value;};
 return {scene,camera,canvas,requests,events,warnings,downloads,textures,sources,preparation,proxy,update,resolve};
}

test('tablet land prepares distant facade maps on approach, retaining exact materials and the original visibility range',async t=>{
 const f=districtPreparationFixture(t,{tabletLand:true});
 await f.update.prepareAt(210,370,f.camera);
 const uploads=()=>f.events.filter(e=>e.startsWith('texture:'+JEFFERSON_BUILDING_URL));
 assert.equal(uploads().length,0);
 assert.ok(f.events.includes('texture:'+models['street-at-sunset']+'#SunsetBlock1'));
 assert.ok(f.events.some(e=>e.startsWith('texture:'+JEFFERSON_STREET_URL)));
 const source=f.textures.find(tex=>tex.name===JEFFERSON_BUILDING_URL+'#JEF_detroit_38139');
 assert.ok(source);
 const shown=()=>{
  let found=false;
  f.scene.traverseVisible(o=>{if(o instanceof T.InstancedMesh&&o.material.map===source)found=true;});
  return found;
 };
 // Assigned cell center (-840,360), 405 m visibility, 160 m prefetch.
 assert.equal(shown(),false);
 await f.update.prepareAt(-340,360,f.camera);
 assert.deepEqual(uploads(),['texture:'+source.name]);assert.equal(shown(),false);
 await f.update.prepareAt(-436,360,f.camera);
 assert.equal(shown(),true);
 await f.update.prepareAt(210,370,f.camera);
 await f.update.prepareAt(-840,360,f.camera);
 assert.equal(shown(),true);assert.equal(uploads().length,1);
 assert.equal(f.warnings.length,0);
});

test('explicit district preparation waits for unresolved downloads and nested GPU work before publishing the warmup view',async t=>{
 const f=districtPreparationFixture(t,{holdDownloads:true});
 let prepared=false;
 const ready=f.update.prepareAt(209.8698,369.5784,f.camera).then(()=>{prepared=true;});
 await nextTask();
 assert.deepEqual(f.requests,[models['street-at-sunset'],models['detroit-scenery']]);
 assert.equal(prepared,false,'Waiting only the current GPU promise tail would return before these downloads');
 assert.equal(f.events.length,0);assert.equal(f.proxy.visible,true);
 f.resolve(models['street-at-sunset']);
 await nextTask();assert.equal(prepared,false,'The other full load/preparation transaction is still pending');
 f.resolve(models['detroit-scenery']);await ready;
 assert.equal(prepared,true);assert.equal(f.proxy.visible,false);
 assert(f.events.some(e=>e.startsWith('texture:'+JEFFERSON_STREET_URL)),'The nested Jefferson street-kit warmup completed too');
 assert(f.events.some(e=>e.startsWith('texture:'+JEFFERSON_BUILDING_URL)),'Assigned building textures are retained');
 assert.equal(f.warnings.length,0);
 const state=jeffersonAssetSnapshot(f.scene) as {buildings:string;props:string};
 assert.equal(state.buildings,'published');assert.equal(state.props,'published');
 const uploaded=f.events.length,requested=f.requests.length;
 await f.preparation.run(async()=>{f.update(209.8698,369.5784,f.camera,false);await nextTask();await nextTask();
  assert.equal(f.events.length,uploaded,'No late district uploads or compiles run during the strict view owner');
  assert.equal(f.requests.length,requested,'Publication does not dispatch follow-up requests');
 });
 for(const texture of f.textures)assert.deepEqual(Array.from((texture.image as {data:Uint8Array}).data),[41,97,163,255]);
});

test('late district downloads cannot enter GPU preparation while a strict view owns the shared lane',async t=>{
 const f=districtPreparationFixture(t,{holdDownloads:true}),release=deferred<void>();
 f.update(209.8698,369.5784,f.camera);
 const view=f.preparation.run(async()=>{await release.promise;});
 await Promise.resolve();
 f.resolve(models['street-at-sunset']);f.resolve(models['detroit-scenery']);
 await nextTask();await nextTask();
 assert.equal(f.events.length,0,'Resolved network work must queue behind the active view');
 assert.equal(f.proxy.visible,true);
 release.resolve();await view;await f.update.prepareAt(209.8698,369.5784,f.camera);
 assert(f.events.length>0);assert.equal(f.proxy.visible,false);assert.equal(f.warnings.length,0);
});

test('selection-only district updates preserve visibility and resume request dispatch at an unchanged position',async t=>{
 const f=districtPreparationFixture(t);
 f.update(209.8698,369.5784,f.camera,false);
 assert.equal(f.requests.length,0);
 f.update(209.8698,369.5784,f.camera);
 assert.deepEqual(f.requests,[models['street-at-sunset'],models['detroit-scenery']]);
 await f.update.prepareAt(209.8698,369.5784,f.camera);
 const originalBlocks=f.scene.children.find(root=>root.getObjectByName('Street at Sunset · city blocks'));
 assert(originalBlocks,'The original nearby block remains part of the prepared scene');
 const requestCount=f.requests.length;
 f.update(9000,9000,f.camera,false);assert.equal(originalBlocks.parent,null);
 f.update(209.8698,369.5784,f.camera,false);assert.equal(originalBlocks.parent,f.scene);
 assert.equal(f.requests.length,requestCount,'Visibility selection neither reloads nor speculatively requests assets');
});

test('failed district loads keep existing proxies and preserve the original retry delay',async t=>{
 const f=districtPreparationFixture(t,{holdDownloads:true});let now=0;
 t.mock.method(performance,'now',()=>now);
 const ready=f.update.prepareAt(209.8698,369.5784,f.camera);
 f.downloads.get(models['street-at-sunset'])!.reject(Error('fixture download failed'));
 f.downloads.get(models['detroit-scenery'])!.reject(Error('fixture download failed'));
 await ready;
 assert.equal(f.proxy.visible,true);assert.equal(f.events.length,0);assert.equal(f.warnings.length,2);
 await f.update.prepareAt(209.8698,369.5784,f.camera);assert.equal(f.requests.length,2);
 now=15000;
 const retry=f.update.prepareAt(209.8698,369.5784,f.camera);
 assert.equal(f.requests.length,4,'The unchanged 15-second retry boundary remains eligible');
 f.resolve(models['street-at-sunset']);f.resolve(models['detroit-scenery']);await retry;
 assert.equal(f.proxy.visible,false);assert(f.events.length>0);
});

test('a lost context rejects queued district GPU work without publishing stale assets or hiding proxies',async t=>{
 const f=districtPreparationFixture(t),release=deferred<void>();
 const view=f.preparation.run(async()=>{await release.promise;});
 const ready=f.update.prepareAt(209.8698,369.5784,f.camera);
 await nextTask();f.canvas.dispatchEvent(new Event('webglcontextlost'));
 release.resolve();await view;await ready;
 assert.equal(f.events.length,0);assert.equal(f.proxy.visible,true);
 assert.equal(f.warnings.length,2);
 assert(f.warnings.every(args=>String(args[2]).includes('context lost')));
 assert.deepEqual(f.scene.children,[f.proxy]);
});

test('tablet bridge kits decode once without publishing or warming ahead of the strict view',async t=>{
 const f=districtPreparationFixture(t,{tabletLand:true});
 f.update.stageBridgeKits();f.update.stageBridgeKits();
 await nextTask();
 assert.deepEqual(f.requests,[JEFFERSON_STREET_URL,JEFFERSON_BUILDING_URL]);
 assert.equal(f.events.length,0);assert.deepEqual(f.scene.children,[f.proxy]);
 await f.update.prepareAt(210,370,f.camera);
 for(const url of [JEFFERSON_STREET_URL,JEFFERSON_BUILDING_URL])assert.equal(f.requests.filter(r=>r===url).length,1);
 assert.equal(f.warnings.length,0);
 assert.ok(f.events.some(e=>e.startsWith('texture:'+JEFFERSON_STREET_URL)));
});
test('Ultra approach packs are decoded once and only published by the real view',async t=>{
 const f=districtPreparationFixture(t,{tabletLand:true});
 f.update.stageBridgeKits(true);f.update.stageBridgeKits(true);
 await nextTask();
 const urls=[JEFFERSON_STREET_URL,JEFFERSON_BUILDING_URL,models['detroit-scenery'],models['street-at-sunset']];
 assert.deepEqual(f.requests,urls);assert.equal(f.events.length,0);assert.deepEqual(f.scene.children,[f.proxy]);
 await f.update.prepareAt(210,370,f.camera);
 for(const url of urls)assert.equal(f.requests.filter(r=>r===url).length,1);
 assert.ok(f.events.includes('texture:'+models['street-at-sunset']+'#SunsetBlock1'));
 assert.equal(f.warnings.length,0);
});

test('GPU loss releases both unclaimed kits and restored views use fresh assets',async t=>{
 const urls=[JEFFERSON_STREET_URL,JEFFERSON_BUILDING_URL];
 const f=districtPreparationFixture(t,{tabletLand:true,holdUrls:urls});
 f.update.stageBridgeKits();
 const checks=urls.map(url=>watchDisposal(f.resolve(url).scene));
 await nextTask();f.canvas.dispatchEvent(new Event('webglcontextlost'));
 await nextTask();checks.forEach(check=>check());
 assert.deepEqual(f.events,[]);assert.deepEqual(f.scene.children,[f.proxy]);
 f.canvas.dispatchEvent(new Event('webglcontextrestored'));
 f.update.stageBridgeKits();assert.deepEqual(f.requests,[...urls,...urls]);
 for(const url of urls)f.resolve(url);
 await nextTask();f.canvas.dispatchEvent(new Event('webglcontextlost'));
});

const flushPreparations=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function watchDisposal(root:T.Object3D){
 const geometry=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
 root.traverse(object=>{if(!(object instanceof T.Mesh))return;geometry.add(object.geometry);
  for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);
 });
 for(const material of materials)for(const value of Object.values(material))if(value instanceof T.Texture)textures.add(value);
 const expected=geometry.size+materials.size+textures.size;let disposed=0;
 for(const resource of [...geometry,...materials,...textures])resource.addEventListener('dispose',()=>{disposed++;});
 return ()=>assert.equal(disposed,expected,'Every late unpublished geometry, material and texture is released exactly once');
}

test('unresolved district downloads use the existing 45-second asset budget and dispose late results',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const f=districtPreparationFixture(t,{holdDownloads:true});let prepared=false;
 const ready=f.update.prepareAt(209.8698,369.5784,f.camera).then(()=>{prepared=true;});
 t.mock.timers.tick(44_999);await flushPreparations();assert.equal(prepared,false);
 t.mock.timers.tick(1);await ready;
 assert.equal(prepared,true);assert.equal(f.proxy.visible,true);assert.equal(f.events.length,0);
 assert.equal(f.warnings.length,2);assert(f.warnings.every(args=>String(args[2]).includes('preparation deadline')));
 const late=[models['street-at-sunset'],models['detroit-scenery']].map(url=>f.resolve(url));
 const checks=late.map(({scene})=>watchDisposal(scene));
 await flushPreparations();checks.forEach(check=>check());
 assert.equal(f.events.length,0);assert.equal(f.proxy.visible,true);assert.deepEqual(f.scene.children,[f.proxy]);
});

for(const [url,part] of [[JEFFERSON_BUILDING_URL,'buildings'],[JEFFERSON_STREET_URL,'props']] as const){
 test(`nested Jefferson ${part} requests are bounded, keep the original fallback and release late resources`,async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=districtPreparationFixture(t,{holdUrls:[url]});let prepared=false;
  const ready=f.update.prepareAt(209.8698,369.5784,f.camera).then(()=>{prepared=true;});
  for(let i=0;i<50&&!f.downloads.has(url);i++){await flushPreparations();t.mock.timers.tick(0);}
  assert(f.downloads.has(url),'The real nested loader is the request under test');
  t.mock.timers.tick(44_999);await flushPreparations();assert.equal(prepared,false);
  t.mock.timers.tick(1);
  for(let i=0;i<50&&!prepared;i++){await flushPreparations();t.mock.timers.tick(0);}
  await ready;
  const state=jeffersonAssetSnapshot(f.scene) as {buildings:string;props:string};
  assert.equal(state[part],'fallback');assert.equal(f.proxy.visible,false,'The complete original street pack is still published');
  assert.equal(f.warnings.length,1);assert(String(f.warnings[0][1]).includes('preparation deadline'));
  const eventCount=f.events.length,late=f.resolve(url),check=watchDisposal(late.scene);
  await flushPreparations();check();
  assert.equal(f.events.length,eventCount);assert.equal(state[part],'fallback');
 });
}

test('context loss cancels unresolved district requests and late completion cannot revive the old GPU lifetime',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const f=districtPreparationFixture(t,{holdDownloads:true});
 const ready=f.update.prepareAt(209.8698,369.5784,f.camera);
 f.canvas.dispatchEvent(new Event('webglcontextlost'));await ready;
 f.canvas.dispatchEvent(new Event('webglcontextrestored'));
 assert.equal(f.events.length,0);assert.equal(f.proxy.visible,true);
 assert.equal(f.warnings.length,2);assert(f.warnings.every(args=>String(args[2]).includes('context lost')));
 const late=[models['street-at-sunset'],models['detroit-scenery']].map(url=>f.resolve(url));
 const checks=late.map(({scene})=>watchDisposal(scene));
 await flushPreparations();checks.forEach(check=>check());
 t.mock.timers.tick(45_000);await flushPreparations();
 assert.equal(f.events.length,0);assert.equal(f.warnings.length,2);assert.deepEqual(f.scene.children,[f.proxy]);
});
