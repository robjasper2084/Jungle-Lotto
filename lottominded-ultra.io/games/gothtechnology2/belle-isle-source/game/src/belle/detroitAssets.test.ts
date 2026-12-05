import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import * as T from 'three';
import {districtBatchVisible,updateDistrictPack} from './detroitAssets.ts';
import {districtTileBatch} from './detroitScene.ts';
import {createDistrictProxyVisibility} from './districtProxyVisibility.ts';
import {JEFFERSON_BUILDING_PLACEMENTS} from './jeffersonPlacements.ts';
import {cacheStaticLocalTransform} from './staticLocalTransform.ts';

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

function proxyFixture(multiDraw:boolean){
 const scene=new T.Scene(),fallback=new T.Group(),material=new T.MeshStandardMaterial();scene.add(fallback);
 const visibility=createDistrictProxyVisibility(scene),build=districtTileBatch(fallback,material,'assigned fallback',multiDraw,240);
 for(const [id,x] of [['assigned-a',10],['same-tile',20],['assigned-b',490]] as const)
  build.add([x,5],new T.BoxGeometry(3,5,2).translate(x,3,5),id);
 const registered:{ids:readonly string[];object:T.Mesh;instanceId?:number}[]=[];
 const update=build.finish(undefined,(ids,object,instanceId)=>{registered.push({ids,object,instanceId});visibility.register(ids,object,instanceId);});
 return {scene,fallback,visibility,registered,update,dispose(){fallback.traverse(object=>{if(object instanceof T.Mesh){object.geometry.dispose();if(object instanceof T.BatchedMesh)object.dispose();}});material.dispose();}};
}

for(const multi of [false,true])test('assigned proxy receipt follows the actual '+(multi?'BatchedMesh instance':'Mesh')+' and its unchanged tile range',t=>{
 const f=proxyFixture(multi);t.after(()=>f.dispose());
 assert.deepEqual(f.registered.map(row=>row.ids),[['assigned-a','same-tile'],['assigned-b']]);
 assert.equal(f.visibility.read('assigned-a'),true);assert.equal(f.visibility.read('missing'),null);
 for(const x of [120,524.99,525,600,1200]){
  f.update(x,120);
  assert.equal(f.visibility.read('assigned-a'),Math.abs(x-120)>=405);
  assert.equal(f.visibility.read('same-tile'),f.visibility.read('assigned-a'));
  assert.equal(f.visibility.read('assigned-b'),Math.abs(x-600)>=405);
 }
 f.update(2000,120);f.fallback.visible=false;assert.equal(f.visibility.read('assigned-a'),false);
 f.fallback.visible=true;f.fallback.removeFromParent();assert.equal(f.visibility.read('assigned-a'),false);
 f.scene.add(f.fallback);assert.equal(f.visibility.read('assigned-a'),true);
 const target=f.registered[0];target.object.visible=false;assert.equal(f.visibility.read('assigned-a'),false);
 target.object.visible=true;
 (target.object.material as T.Material).visible=false;assert.equal(f.visibility.read('assigned-a'),false);
 assert.equal(f.visibility.read('not-the-registered-target'),null);
});

test('missing, ambiguous, replaced and invalid proxy identities cannot certify hidden targets',t=>{
 const f=proxyFixture(false);t.after(()=>f.dispose());const first=f.registered[0];
 assert.equal(f.visibility.read('unknown'),null);
 f.visibility.register(['assigned-a'],f.registered[1].object);
 assert.equal(f.visibility.read('assigned-a'),null,'A conflicting registration must not borrow another target tile');
 const oldGeometry=first.object.geometry,replacement=new T.BoxGeometry();first.object.geometry=replacement;
 assert.equal(f.visibility.read('same-tile'),null);first.object.geometry=oldGeometry;replacement.dispose();
 const missing=createDistrictProxyVisibility(f.scene);missing.register(['bad-instance'],first.object,0);
 assert.equal(missing.read('bad-instance'),null,'Ordinary meshes cannot stand in for a numbered batch instance');
});

test('a deleted or rebound batch instance remains unknown even beneath a hidden ancestor',t=>{
 const f=proxyFixture(true);t.after(()=>f.dispose());const first=f.registered[0],batch=first.object as T.BatchedMesh;
 batch.setGeometryIdAt(first.instanceId!,batch.getGeometryIdAt(f.registered[1].instanceId!));
 assert.equal(f.visibility.read('assigned-a'),null,'The registered geometry identity must still belong to that instance');
 batch.deleteInstance(f.registered[1].instanceId!);f.fallback.visible=false;
 assert.equal(f.visibility.read('assigned-b'),null,'Hidden ancestry cannot turn an invalid instance into a false receipt');
 const wrong=createDistrictProxyVisibility(f.scene);wrong.register(['out-of-range'],batch,9999);
 assert.equal(wrong.read('out-of-range'),null);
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
 const visibility=createDistrictProxyVisibility(scene),material=new T.MeshBasicMaterial();
 const target=JEFFERSON_BUILDING_PLACEMENTS[0].buildingId,other=JEFFERSON_BUILDING_PLACEMENTS[1].buildingId;
 const build=districtTileBatch(fallback,material,'real target fallback',true,240);
 build.add([10,5],new T.BoxGeometry().translate(10,0,5),target);
 const update=build.finish(undefined,visibility.register);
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
