import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {replaceableLegacyMesh,STUDY_SITES,installStagedLandmarkStudies} from './stagedLandmarkStudies.ts';
import {addWaterfrontSkyline,excludeWaterfrontSkylineSites,waterfrontSkylineSiteReceipts} from './waterfrontSkyline.ts';
import {StaticPaletteBatch} from './staticPaletteBatch.ts';
import {createStagedLandmarkProof} from './stagedLandmarkProof.ts';
import {readStagedGroundFit} from './stagedLandmarkGroundFit.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import skylinePlan from './windsorSkyline.json' with {type:'json'};

const originalFetch=globalThis.fetch;
function scene(){
 const root=new T.Group();
 for(const name of [
  '107310050_Conservatory restored gray steel',
  '107310050_Conservatory leaf 0',
  '107227742_Aquarium aged limestone',
  '107227742_Aquarium jade glazed tile',
  '9146545_Scott Fountain carved marble'
 ]){const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());mesh.name=name;root.add(mesh);}
 return root;
}
function loader(){
 let count=0;
 return {parseAsync:async(_bytes:ArrayBuffer,_path:string)=>{
  count++;
  const root=new T.Group();
  root.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({transparent:count%2===0,opacity:count%2===0?.5:1})));
  return {scene:root};
 }} as any;
}
async function modelFetch(url:RequestInfo|URL){
 const name=decodeURIComponent(String(url).split('/').at(-1)!);
 const raw=await readFile(new URL(`../../public/belle/staged-architecture/${name}`,import.meta.url));
 return new Response(new Uint8Array(raw),{status:200});
}

test('explicit identifier classifier protects interiors and leaves Scott and roads untouched',()=>{
 assert.equal(replaceableLegacyMesh('107310050','107310050_Conservatory restored gray steel'),true);
 assert.equal(replaceableLegacyMesh('107310050','107310050_Conservatory leaf 0'),false);
 assert.equal(replaceableLegacyMesh('107227742','107227742_Aquarium aged limestone'),true);
 assert.equal(replaceableLegacyMesh('107227742','107227742_Aquarium river gravel'),false);
 assert.equal(replaceableLegacyMesh('107227742','9146545_Scott stone'),false);
 assert.equal(STUDY_SITES.length,2);
});

const siteIds=STUDY_SITES.map(s=>s.id);
test('the installed study levels retain original finishes and match the walking surfaces',async()=>{
 const source=new GLTFLoader();
 source.register(()=>({name:'skip-image-decode',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const bytes=await readFile(new URL('../../public/belle/landmarks.glb',import.meta.url));
 const {scene:landmarks}=await source.parseAsync(Uint8Array.from(bytes).buffer,'');
 const material=(name:string)=>(landmarks.getObjectByName(name) as T.Mesh).material;
 const brick=material('107227742_Weathered_red_brick');
 const limestone=material('107227742_Aquarium_aged_limestone');
 const inscription=material('107227742_Aquarium_inscription_limestone');
 const glazing=material('107310050_Conservatory_clear_panes');
 const frame=landmarks.getObjectByName('107310050_Conservatory_restored_gray_steel') as T.Mesh;
 const panes=landmarks.getObjectByName('107310050_Conservatory_clear_panes') as T.Mesh;
 landmarks.updateMatrixWorld(true);
 const framePose=frame.matrixWorld.clone(),panePose=panes.matrixWorld.clone();
 globalThis.fetch=modelFetch as typeof fetch;
 try{
  const installed=await installStagedLandmarkStudies(new GLTFLoader(),landmarks);
  const map=JSON.parse(await readFile(new URL('../../public/belle/map.json',import.meta.url),'utf8')) as ParkMap;
  landmarks.updateMatrixWorld(true);
  const fit=readStagedGroundFit(landmarks,new ParkTerrain(map),{aquarium:map.aquarium,conservatory:map.conservatory});
  assert.equal(fit.structuralReceiptPassed,true);
  const exteriorSteps=fit.stairs.samples.filter(sample=>sample.part==='outside-step');
  assert.equal(exteriorSteps.length,48);
  assert(exteriorSteps.every(sample=>sample.surface?.mesh==='EntranceOutsideSteps__live_limestone'));
  const camera=new T.PerspectiveCamera();
  for(const spec of STUDY_SITES){
   const lod=landmarks.getObjectByName(spec.id+'_STAGED_LODS') as T.LOD;
   for(const [distance,level] of [[30,0],[220,1],[600,2],[20,0]]){
    camera.position.copy(lod.position).add(new T.Vector3(0,0,distance));
    camera.updateMatrixWorld(true);
    lod.update(camera);
    assert.deepEqual(lod.levels.flatMap((candidate,index)=>candidate.object.visible?[index]:[]),[level]);
   }
  }
  for(let level=0;level<3;level++){
   const aquarium=landmarks.getObjectByName('107227742_STAGED_LOD'+level)!;
   const part=(name:string)=>aquarium.getObjectByName('North entrance · '+name) as T.Mesh;
   const letters=part('Aquarium inscription limestone'),masonry=part('Aquarium aged limestone');
   const canopy=part('Aquarium entrance patinated copper');
   assert.equal(letters.material,inscription);assert.equal(masonry.material,limestone);
   assert.equal((aquarium.getObjectByName('EntranceOutsideSteps__live_limestone') as T.Mesh).material,limestone);
   assert.equal(part('Weathered red brick').material,brick);
   for(const mesh of [letters,masonry,canopy]){
    mesh.geometry.computeBoundingBox();
    assert.ok(mesh.geometry.index!.count>0);
   }
   assert.ok(Math.abs(letters.geometry.boundingBox!.max.y-5.29)<.02);
   assert.ok(Math.abs(masonry.geometry.boundingBox!.max.y-7.63)<.02);
   assert.ok(Math.abs(canopy.geometry.boundingBox!.min.y-4.9)<.15);
   assert.equal(aquarium.getObjectByName('PortalStoneVoussoirs__limestone'),undefined);
   const roof=aquarium.getObjectByName('RoofPatinatedCopperPanels__copper') as T.Mesh;
   const rp=roof.geometry.getAttribute('position'),north:number[]=[],rearHeights:number[]=[];
   for(let i=0;i<rp.count;i++){
    if(rp.getZ(i)>38)north.push(rp.getY(i));
    if(rp.getZ(i)<-38)rearHeights.push(rp.getY(i));
   }
   assert.ok(Math.min(...north)>=4.79 && Math.max(...north)<4.91);
   assert.ok(Math.max(...north)-Math.min(...north)>.09 && Math.max(...rearHeights)>9.7);
   const rear=aquarium.getObjectByName('FacadeRearWall__brick') as T.Mesh;
   assert.equal(rear.material,brick);
   const uv=rear.geometry.getAttribute('uv');
   assert.ok(uv.array.every(Number.isFinite)&&new Set(uv.array).size>2);
   const house=landmarks.getObjectByName('107310050_STAGED_LOD'+level)!;
   if(level===0){
    for(const [source,pose] of [[frame,framePose],[panes,panePose]] as const){
     const close=house.getObjectByName('Reference_'+source.name) as T.Mesh;
     assert.equal(close.geometry,source.geometry);
     assert.equal(close.material,source.material);
     assert.ok(close.matrixWorld.elements.every((v,i)=>Math.abs(v-pose.elements[i])<1e-8));
    }
    assert.equal((house.getObjectByName('Reference_'+panes.name) as T.Mesh).castShadow,false);
    assert.ok(house.getObjectByName('VestibuleFlushThreshold__sidewalk'));
    assert.equal(house.getObjectByName('VestibuleWestFacadePiers__steel'),undefined);
    continue;
   }
   assert.equal(house.getObjectByName('Reference_'+frame.name),undefined);
   for(const name of ['VestibuleWestFacadePiers__steel','VestibuleDoorHeader__steel']){
    const panel=house.getObjectByName(name) as T.Mesh;
    assert.equal(panel.material,glazing);
    assert.equal(panel.castShadow,false);
   }
   assert.equal(house.getObjectByName('VestibuleGlassSideLights__glass'),undefined);
  }
  installed.rollback();
  assert.equal(material('107227742_Weathered_red_brick'),brick);
 }finally{globalThis.fetch=originalFetch;}
});
function skylineFixture(){const world=new T.Scene(),landmarks=scene();world.add(landmarks);const skyline=addWaterfrontSkyline(world);return{world,landmarks,skyline};}
function allMeshes(root:T.Object3D){const meshes:T.Mesh[]=[];root.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o);});return meshes;}
function portalRay(root:T.Object3D,site:'aquarium'|'conservatory'){
 const c=site==='aquarium'?{position:[1348.7537841068875,5.1,1120.9909914392567],direction:[.2902483645901151,-.33384714224459117,.896828842348351]}:
  {position:[1303.3992736362825,5.1,1183.5679306910174],direction:[.896828842348351,-.3338471422445911,-.29024836459011505]};
 const camera=new T.PerspectiveCamera(60,1.6,.08,22000);camera.position.fromArray(c.position);camera.lookAt(camera.position.clone().add(new T.Vector3().fromArray(c.direction)));camera.updateMatrixWorld(true);root.updateMatrixWorld(true);
 const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(0,1-230/800*2),camera);ray.far=20;return ray.intersectObject(root,true);
}

test('actual skyline source duplicates both photographed open portals and exact-ID exclusion removes only their index membership',()=>{
 const {skyline}=skylineFixture(),meshes=allMeshes(skyline),before=meshes.map(mesh=>({mesh,geometry:mesh.geometry,material:mesh.material,hook:mesh.onBeforeRender}));
 assert.deepEqual(skylinePlan.buildings.filter(b=>siteIds.includes(b.id as typeof siteIds[number])).map(b=>[b.id,b.height]),[['107227742',3.4],['107310050',10.2]]);
 for(const site of ['aquarium','conservatory']as const){const first=portalRay(skyline,site)[0];assert.equal(first.object.name,'Windsor waterfront stone');assert.ok(first.distance>10&&first.distance<13);}
 const original=waterfrontSkylineSiteReceipts(skyline,siteIds)!;assert.ok(original.every(r=>r.known&&r.attached&&r.vertices!>0));
 const handle=excludeWaterfrontSkylineSites(skyline,siteIds);assert.equal(handle.intact(),true);
 const after=waterfrontSkylineSiteReceipts(skyline,siteIds)!;assert.ok(after.every(r=>r.known&&r.attached&&r.vertices===0));
 for(const {mesh,geometry,material} of before){
  assert.equal(mesh.material,material);for(const [name,attribute]of Object.entries(geometry.attributes)){const current=mesh.geometry.getAttribute(name).array;assert.deepEqual(new Uint8Array(current.buffer,current.byteOffset,current.byteLength),new Uint8Array(attribute.array.buffer,attribute.array.byteOffset,attribute.array.byteLength),'every original attribute bit remains intact: '+name);}
  if(mesh.geometry!==geometry){
   assert.ok(mesh.geometry.index);let previous=-1;for(const index of mesh.geometry.index.array){assert.ok(index>previous,'unrelated vertex submission order is retained');previous=index;}
   assert.equal(mesh.geometry.index.count,geometry.getAttribute('position').count-original.reduce((n,r)=>n+r.vertices!,0));
  }
 }
 for(const site of ['aquarium','conservatory']as const)assert.equal(portalRay(skyline,site).length,0);
 let disposed=0;const owned=meshes.filter(m=>m.geometry!==before.find(b=>b.mesh===m)!.geometry).map(m=>m.geometry);for(const geo of owned)geo.addEventListener('dispose',()=>disposed++);
 handle.rollback();handle.rollback();assert.equal(disposed,owned.length);
 for(const {mesh,geometry,material,hook}of before){assert.equal(mesh.geometry,geometry);assert.equal(mesh.material,material);assert.equal(mesh.onBeforeRender,hook);}
 assert.deepEqual(waterfrontSkylineSiteReceipts(skyline,siteIds),original);
 for(const site of ['aquarium','conservatory']as const)assert.equal(portalRay(skyline,site)[0].object.name,'Windsor waterfront stone');
});

test('unverified final GLB leaves actual skyline geometry and legacy child order intact',async()=>{
 const {landmarks,skyline}=skylineFixture(),before=landmarks.children.slice(),geometries=allMeshes(skyline).map(m=>m.geometry);let count=0;
 globalThis.fetch=(async url=>++count===6?new Response(new Uint8Array([1,2,3])):modelFetch(url)) as typeof fetch;
 try{await assert.rejects(installStagedLandmarkStudies(loader(),landmarks,skyline),/hash mismatch/);assert.deepEqual(landmarks.children,before);assert.deepEqual(allMeshes(skyline).map(m=>m.geometry),geometries);}
 finally{globalThis.fetch=originalFetch;}
});

test('failed skyline transaction restores every legacy facade and retains every unrelated source',async()=>{
 const {landmarks,skyline}=skylineFixture(),before=landmarks.children.slice(),mesh=allMeshes(skyline)[0],foreign=mesh.geometry.clone();mesh.geometry=foreign;
 globalThis.fetch=modelFetch as typeof fetch;
 try{await assert.rejects(installStagedLandmarkStudies(loader(),landmarks,skyline),/source changed/);assert.deepEqual(landmarks.children,before);assert.equal(mesh.geometry,foreign);}
 finally{globalThis.fetch=originalFetch;}
});

test('detached, disposed or replaced staged owners restore the prior skyline and exact legacy order',async()=>{
 for(const action of ['rollback','remove','geometry-dispose','material-dispose','geometry-replace','material-replace','skyline-dispose','skyline-range','skyline-groups']as const){
  const {landmarks,skyline}=skylineFixture(),before=landmarks.children.slice(),geometries=allMeshes(skyline).map(m=>m.geometry);
  globalThis.fetch=modelFetch as typeof fetch;
  try{
   const handle=await installStagedLandmarkStudies(loader(),landmarks,skyline);handle.sealOwnership();
   assert.ok(waterfrontSkylineSiteReceipts(skyline,siteIds)!.every(s=>s.vertices===0));
   const lod=landmarks.getObjectByName('107310050_STAGED_LODS')!,mesh=allMeshes(lod)[0];
   if(action==='rollback')handle.rollback();else if(action==='remove')lod.removeFromParent();else if(action==='geometry-dispose')mesh.geometry.dispose();
   else if(action==='material-dispose')(mesh.material as T.Material).dispose();else if(action==='geometry-replace')mesh.geometry=mesh.geometry.clone();
   else if(action==='material-replace')mesh.material=(mesh.material as T.Material).clone();
   else if(action==='skyline-range'||action==='skyline-groups'){
    const geometry=allMeshes(skyline)[0].geometry;if(action==='skyline-range')geometry.setDrawRange(0,0);else geometry.addGroup(0,0,0);
    assert.ok(waterfrontSkylineSiteReceipts(skyline,siteIds)!.every(s=>!s.known&&s.vertices===null),'mutated selection must never be certified as zero duplicate vertices');
   }else allMeshes(skyline)[0].geometry.dispose();
   assert.equal(handle.maintainOwnership(),false,action);assert.deepEqual(landmarks.children,before,action);assert.deepEqual(allMeshes(skyline).map(m=>m.geometry),geometries,action);
   assert.ok(waterfrontSkylineSiteReceipts(skyline,siteIds)!.every(s=>s.vertices!>0),action);
  }finally{globalThis.fetch=originalFetch;}
 }
});

test('rollback retires the actual staged static palette owner and the proof rejects external skyline duplicates',async()=>{
 const {world,landmarks,skyline}=skylineFixture(),skylineMesh=allMeshes(skyline)[0],originalSkyline=skylineMesh.geometry;globalThis.fetch=modelFetch as typeof fetch;
 let palette:StaticPaletteBatch|undefined;
 try{
  const handle=await installStagedLandmarkStudies(loader(),landmarks,skyline),sources=allMeshes(landmarks).filter(m=>m.parent?.name.includes('_STAGED_LOD'));
  palette=new StaticPaletteBatch(sources);world.add(palette.root);assert.ok(palette.stats.batches>0);handle.sealOwnership();
  const terrain={height:()=>2,obstructed:()=>false,raycastObstacle:()=>null},proof=createStagedLandmarkProof(landmarks,terrain,{},skyline),camera=new T.PerspectiveCamera(60,1.6,.08,22000);
  camera.position.set(1330.8,5,1174.7);camera.updateMatrixWorld();proof.observeActor({x:1330.8,y:2,z:1174.7,headingY:0,speed:0,footBlend:0},false);proof.observeView(1,0,0,camera);
  assert.equal(proof.publicApi.snapshot().ready,true);assert.ok(proof.publicApi.snapshot().sites.every(s=>s.skylineDuplicate?.vertices===0));
  const excluded=skylineMesh.geometry;skylineMesh.geometry=originalSkyline;
  assert.ok(proof.publicApi.snapshot().sites.every(s=>s.installedLods===3));assert.equal(proof.publicApi.snapshot().ready,false,'intact staged models cannot conceal a duplicate outside landmarks.scene');
  skylineMesh.geometry=excluded;assert.equal(handle.maintainOwnership(),true);
  palette.beginView(false,camera);palette.endView();handle.rollback();palette.beginView(false,camera);
  for(const child of palette.root.children){assert.ok(child instanceof T.BatchedMesh);for(let i=0;i<child.maxInstanceCount;i++)assert.equal(child.getVisibleAt(i),false,'detached replacement cannot ghost through its existing batch');}
  palette.endView();assert.equal(proof.publicApi.snapshot().ready,false);assert.ok(proof.publicApi.snapshot().sites.every(s=>s.skylineDuplicate?.vertices!>0));
 }finally{palette?.dispose();globalThis.fetch=originalFetch;}
});

test('skyline exclusion forwards callback identity, arguments, return and errors once, with owned restoration',()=>{
 const {skyline}=skylineFixture(),mesh=allMeshes(skyline)[0],seen:unknown[][]=[],result={returned:true},failure=new Error('original callback');let fail=false;
 const before=function(this:T.Mesh,...args:unknown[]){assert.equal(this,mesh);seen.push(args);if(fail)throw failure;return result;};mesh.onBeforeRender=before;
 const handle=excludeWaterfrontSkylineSites(skyline,siteIds),args=[1,2,3,4,5,6];
 assert.equal(Reflect.apply(mesh.onBeforeRender,mesh,args),result);assert.deepEqual(seen,[args]);fail=true;
 assert.throws(()=>Reflect.apply(mesh.onBeforeRender,mesh,args),error=>error===failure);assert.equal(seen.length,2);
 assert.throws(()=>excludeWaterfrontSkylineSites(skyline,siteIds),/ownership unavailable/);
 handle.rollback();assert.equal(mesh.onBeforeRender,before);
 assert.throws(()=>excludeWaterfrontSkylineSites(skyline,['unknown']),/missing or ambiguous/);
});

test('six immutable authored GLBs pass the exact source-hash contract before detach',async t=>{
 for(const spec of STUDY_SITES){
  for(let index=0;index<3;index++)await t.test(spec.files[index],async()=>{
   const {createHash}=await import('node:crypto');
   const data=await readFile(new URL(`../../public/belle/staged-architecture/${spec.files[index]}`,import.meta.url));
   assert.equal(createHash('sha256').update(data).digest('hex'),spec.hashes[index]);
  });
 }
});

test('all six model levels load before facade detaches; only old exterior is removed, with rollback available',async()=>{
 globalThis.fetch=modelFetch as typeof fetch;
 try{
  const root=scene();const saved=[...root.children];
  const result=await installStagedLandmarkStudies(loader(),root);
  assert.deepEqual(result.installed.map(x=>x.removedFacades),[1,1]);
  assert.equal(root.getObjectByName('107310050_Conservatory restored gray steel'),undefined);
  assert.equal(root.getObjectByName('107227742_Aquarium aged limestone'),undefined);
  for(const interior of ['107310050_Conservatory leaf 0','107227742_Aquarium jade glazed tile','9146545_Scott Fountain carved marble'])assert.ok(root.getObjectByName(interior));
  const lods=root.children.filter(x=>x instanceof T.LOD) as T.LOD[];
  assert.equal(lods.length,2);
  assert.deepEqual(lods.map(x=>x.levels.length),[3,3]);
  assert.deepEqual(lods[0].position.toArray(),[1330.8,2,1174.7]);
  assert.deepEqual(lods[1].position.toArray(),[1363.78,2,1167.42]);
  assert.equal(lods[0].levels[1].object.visible,false);
  result.rollback();
  assert.equal(root.children.filter(x=>x instanceof T.LOD).length,0);
  for(const old of saved)assert.ok(root.getObjectByName(old.name));
 }finally{globalThis.fetch=originalFetch;}
});

test('missing or corrupted final LOD fails before touching legacy facades',async()=>{
 const root=scene(),before=[...root.children];let called=0;
 globalThis.fetch=(async(url:RequestInfo|URL)=>{
  called++;
  if(called===6)return new Response(new Uint8Array([9,9,9]),{status:200});
  return modelFetch(url);
 }) as typeof fetch;
 try{
  await assert.rejects(installStagedLandmarkStudies(loader(),root),/hash mismatch/);
  assert.deepEqual(root.children.map(x=>x.uuid),before.map(x=>x.uuid));
  assert.equal(root.children.filter(x=>x instanceof T.LOD).length,0);
 }finally{globalThis.fetch=originalFetch;}
});

test('the shipped landmark GLB retains tank interiors, paths, rails, benches and complete water lilies',async()=>{
 const bytes=await readFile(new URL('../../public/belle/landmarks.glb',import.meta.url));
 assert.equal(bytes.readUInt32LE(0),0x46546c67);
 assert.equal(bytes.readUInt32LE(16),0x4e4f534a);
 const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
 const names=new Set(gltf.nodes.map((node:{name?:string})=>node.name));
 const retained=[
  ['107227742','107227742_Aquarium illuminated habitat'],
  ['107227742','107227742_Aquarium aged handrails'],
  ['107227742','107227742_Aquarium worn step nosings'],
  ['107310050','107310050_Conservatory concrete paving'],
  ['107310050','107310050_Timber'],
  ['107310050','107310050_Water lily golden heart'],
 ] as const;
 for(const [id,name] of retained){
  assert.ok(names.has(name),'expected original geometry: '+name);
  assert.equal(replaceableLegacyMesh(id,name),false,'exterior swap must retain '+name);
 }
 for(const [id,name] of [
  ['107227742','107227742_Aquarium aged limestone'],
  ['107227742','107227742_Aquarium exterior copper roof'],
  ['107310050','107310050_Conservatory clear panes'],
  ['107310050','107310050_Conservatory restored gray steel'],
 ] as const){
  assert.ok(names.has(name),'expected original exterior: '+name);
  assert.equal(replaceableLegacyMesh(id,name),true);
 }
});


// Both the original and candidate carry rails, but in different parts of the
// entrance. Compare actual triangle bounds, not a broad material/name guess.
async function railTriangleBounds(file:URL,keep:(name:string)=>boolean){
 const bytes=await readFile(file),jsonBytes=bytes.readUInt32LE(12);
 const gltf=JSON.parse(bytes.subarray(20,20+jsonBytes).toString('utf8'));
 const bin=28+jsonBytes,boxes:{min:number[];max:number[]}[]=[];
 function values(index:number){
  const a=gltf.accessors[index],view=gltf.bufferViews[a.bufferView],offset=bin+(view.byteOffset||0)+(a.byteOffset||0);
  assert.equal(view.byteStride,undefined,'The pinned authored GLB stores tightly packed attributes');
  const count=a.count*(a.type==='VEC3'?3:1),size=a.componentType===5126||a.componentType===5125?4:2;
  assert.ok([5126,5125,5123].includes(a.componentType));
  return Array.from({length:count},(_,i)=>a.componentType===5126?bytes.readFloatLE(offset+i*size):a.componentType===5125?bytes.readUInt32LE(offset+i*size):bytes.readUInt16LE(offset+i*size));
 }
 for(const node of gltf.nodes){
  if(node.mesh===undefined||!keep(node.name||''))continue;
  for(const primitive of gltf.meshes[node.mesh].primitives){
   const p=values(primitive.attributes.POSITION),indices=primitive.indices===undefined?Array.from({length:p.length/3},(_,i)=>i):values(primitive.indices);
   for(let i=0;i<indices.length;i+=3){const vertices=indices.slice(i,i+3).map((v:number)=>p.slice(v*3,v*3+3));boxes.push({min:[0,1,2].map(axis=>Math.min(...vertices.map((v:number[])=>v[axis]))),max:[0,1,2].map(axis=>Math.max(...vertices.map((v:number[])=>v[axis])))});}
  }
 }
 return boxes;
}

test('retained merged Aquarium rails do not duplicate any staged entrance rail triangles',async()=>{
 const original=await railTriangleBounds(new URL('../../public/belle/landmarks.glb',import.meta.url),n=>n==='107227742_Aquarium aged handrails');
 assert.equal(original.length,9232);
 for(const file of STUDY_SITES.find(s=>s.id==='107227742')!.files){
  const staged=await railTriangleBounds(new URL('../../public/belle/staged-architecture/'+file,import.meta.url),n=>n.startsWith('Entrance/Rail'));
  let separation=Infinity;
  for(const a of original)for(const b of staged){let d2=0;for(let axis=0;axis<3;axis++){const d=Math.max(0,a.min[axis]-b.max[axis],b.min[axis]-a.max[axis]);d2+=d*d;}separation=Math.min(separation,Math.sqrt(d2));}
  if(file===STUDY_SITES.find(s=>s.id==='107227742')!.files[0])assert.ok(staged.length>0);
  assert.ok(separation>.35,file+' must not introduce duplicate old/new handrails: '+separation);
 }
});


test('actual GLTFLoader names preserve every retained interior and remove only the selected legacy exterior',async()=>{
 const bytes=await readFile(new URL('../../public/belle/landmarks.glb',import.meta.url));
 const loader=new GLTFLoader();
 // This structural import needs no image pixels. Use original binary geometry,
 // nodes, transforms and loader names; bypass only browser-only image decoding.
 loader.register(()=>({name:'structural-image-skip',loadTexture:()=>Promise.resolve(new T.Texture())}));
 const loaded=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
 const checks=[
  ['107227742','Aquarium illuminated habitat',false],['107227742','Aquarium aged handrails',false],
  ['107227742','Aquarium worn step nosings',false],['107227742','Aquarium jade glazed tile',false],
  ['107227742','Aquarium black glazed tile',false],['107227742','Aquarium mosaic floor',false],
  ['107227742','Aquarium warm pendant light',false],['107227742','Aquarium aquatic plants',false],
  ['107227742','Aquarium tank glazing',false],['107227742','Aquarium river gravel',false],
  ['107310050','Conservatory concrete paving',false],['107310050','Timber',false],
  ['107310050','Water lily golden heart',false],['107227742','Aquarium aged limestone',true],
  ['107227742','Aquarium exterior copper roof',true],['107310050','Conservatory clear panes',true],
  ['107310050','Conservatory restored gray steel',true],
 ] as const;
 try{
  const authored=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
  for(const spec of STUDY_SITES)for(const node of authored.nodes){
   if(!node.name?.startsWith(spec.id+'_'))continue;
   const imported=loaded.scene.getObjectByName(T.PropertyBinding.sanitizeNodeName(node.name));
   assert.ok(imported,'Actual loaded site node: '+node.name);
   assert.equal(replaceableLegacyMesh(spec.id,imported.name),replaceableLegacyMesh(spec.id,node.name),'Authored/loaded classifier parity: '+node.name);
  }
  for(const [id,detail,expected] of checks){
   const name=T.PropertyBinding.sanitizeNodeName(id+'_'+detail),node=loaded.scene.getObjectByName(name);
   assert.ok(node,'actual loader produced '+name);assert.ok(node instanceof T.Mesh);
   assert.equal(replaceableLegacyMesh(id,node.name),expected,node.name);
  }
 }finally{
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
  loaded.scene.traverse(o=>{if(o instanceof T.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
  for(const g of geometries)g.dispose();for(const m of materials)m.dispose();
 }
});
