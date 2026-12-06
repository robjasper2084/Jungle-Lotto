import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {JEFFERSON_BUILDING_PLACEMENTS} from './jeffersonPlacements.ts';
import {districtBatchVisible,jeffersonAssetSnapshot,streamDetroitArt,updateDistrictPack} from './detroitAssets.ts';
import {districtTileBatch} from './detroitScene.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';
import {createDistrictProxyObserver} from './districtProxyVisibility.ts';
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

for(const multi of [false,true])test('proxy recovery receipts keep material visibility and ambiguous registration fail-closed '+multi,()=>{
 const {observer,handles}=observedProxies(multi),object=handles.get('0,0')!.object;
 assert.equal(observer.read('a'),true);
 const material=object.material as T.Material;material.visible=false;
 assert.equal(observer.read('a'),false);assert.equal(observer.read('b'),false);
 material.visible=true;assert.equal(observer.read('a'),true);
 observer.register('a','2,0');assert.equal(observer.read('a'),null);assert.equal(observer.read('b'),true);
});

/** Vite substitutes this exact build flag. Keep the module implementation and
 * real dependencies; replace only import.meta's build environment for the two
 * adapter variants, then erase types exactly as the Node test runner does. */
async function assetVariant(enabled:boolean){
 let source=stripTypeScriptTypes(readFileSync(new URL('./detroitAssets.ts',import.meta.url),'utf8'));
 assert.equal((source.match(/import\.meta/g)??[]).length,1);
 source=source.replace('import.meta',JSON.stringify({env:{VITE_JEFFERSON_ASSET_SKINS:enabled?'1':'0'}}));
 source=source.replace(/from\s+['"]([^'"]+)['"]/g,(_match,specifier:string)=>
  'from '+JSON.stringify(specifier.startsWith('.')?new URL(specifier,import.meta.url).href:import.meta.resolve(specifier)));
 return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')) as Promise<typeof import('./detroitAssets.ts')>;
}

for(const enabled of [true,false])test('actual '+(enabled?'candidate':'disabled baseline')+' snapshot reports registered proxy visibility, not exclusions or asset readiness',async t=>{
 const adapter=await assetVariant(enabled),scene=new T.Scene(),fallback=new T.Group();scene.add(fallback);
 const target=JEFFERSON_BUILDING_PLACEMENTS[0].buildingId,other=JEFFERSON_BUILDING_PLACEMENTS[1].buildingId;
 const visibility=createDistrictProxyObserver(scene,new Set([target,other])),material=new T.MeshBasicMaterial();
 const build=districtTileBatch(fallback,material,'real target fallback',true,240);
 visibility.register(target,build.add([10,5],new T.BoxGeometry().translate(10,0,5)));
 const update=build.finish(undefined,visibility.observeTile);
 t.after(()=>{const batch=fallback.children[0] as T.BatchedMesh;batch.geometry.dispose();batch.dispose();material.dispose();});
 let requests=0;t.mock.method(globalThis,'fetch',async()=>{requests++;throw Error('No asset request is expected from a receipt read');});
 const fits=[{id:target,x:10,z:5,yaw:0,w:10,d:10,h:10}];
 const terrain={height:()=>2} as unknown as Parameters<typeof adapter.streamDetroitArt>[2];
 // Deliberately exclude both IDs: that legacy set cannot supply proxy proof.
 adapter.streamDetroitArt(scene,{} as T.WebGLRenderer,terrain,fits,update,new Map(),new Set([target,other]),visibility.read);
 const snapshot=()=>adapter.jeffersonAssetSnapshot(scene) as {enabled:boolean;buildings:string;fittedBuildings:{id:string;proxyVisible:boolean|null;visibleBatches:number}[]};
 const row=(id:string)=>snapshot().fittedBuildings.find(value=>value.id===id)!;
 assert.equal(snapshot().enabled,enabled);assert.equal(snapshot().buildings,enabled?'waiting':'disabled');
 assert.equal(row(target).proxyVisible,true);assert.equal(row(target).visibleBatches,0,'Receipt reads do not pretend asset publication');
 assert.equal(row(other).proxyVisible,null,'An excluded but unregistered ID remains unknown');
 update(120,120);assert.equal(row(target).proxyVisible,false);
 update(2000,120);assert.equal(row(target).proxyVisible,true);
 assert.equal(requests,0);assert.equal(snapshot().buildings,enabled?'waiting':'disabled');
 const unknownScene=new T.Scene();
 adapter.streamDetroitArt(unknownScene,{} as T.WebGLRenderer,terrain,fits,()=>{},new Map(),new Set([target]));
 const unknown=adapter.jeffersonAssetSnapshot(unknownScene) as ReturnType<typeof snapshot>;
 assert.equal(unknown.fittedBuildings.find(value=>value.id===target)!.proxyVisible,null,'A missing reader must fail closed');
});
