import joinedWarmup from '../../scripts/tablet-joined-warmup-source-projection-20261227.json' with {type:'json'};
import tabletWarmup from '../../scripts/tablet-warmup-source-projection-20261227.json' with {type:'json'};
import {terrainParent,reviewedBridgeSource,reviewedJoinedWarmupSource,reviewedTabletWarmupSource,reviewedSafariSource,safariProjectionInputs,reviewedUltraWorldSource,ultraWorldProjectionInput} from './ultraWorldSourceProjection.test-support.ts';
import test from 'node:test';
import jeffersonTerrain from '../../scripts/jefferson-terrain-source-projection-20261229.json' with {type:'json'};
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {setImmediate as tick} from 'node:timers/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {WebGLRenderList} from 'three/src/renderers/webgl/WebGLRenderLists.js';
import {waterfrontMaterialReadiness} from './waterfrontMaterialReadiness.ts';
import {historicalWorldAuthoritySource,originalWorldAuthoritySource} from './waterfrontMaterialReadiness.test-support.ts';
import {historicalCollisionSource,collisionSourceBlob} from './stagedLandmarkCollisionSource.test-support.ts';
import {wildlifeOriginalIntegratedSource} from './wildlifeSourceProjection.test-support.ts';
import {mergedParentSource} from './mergedSourceProjection.test-support.ts';
import {reviewedAutonomousWorldSource,AUTONOMOUS_WORLD_INTEGRATED_BLOB,AUTONOMOUS_WORLD_PREVIOUS_BLOB} from './autonomousWorldSourceProjection.test-support.ts';
import river from '../../scripts/river-source-projection-20261212.json' with {type:'json'};
import woodland from '../../scripts/woodland-source-projection-20261212.json' with {type:'json'};
import shore from '../../scripts/shore-source-projection-20261212.json' with {type:'json'};
import exploration from '../../scripts/river-exploration-source-projection-20261212.json' with {type:'json'};
import ipadStartup from '../../scripts/ipad-startup-source-projection-20261212.json' with {type:'json'};
import {reviewedExplorationSource,reviewedIpadStartupSource,reviewedTerrainBoundsSource} from './productionSourceProjection.test-support.ts';
import {reviewedShoreSource,reviewedRiverSource,reviewedWoodlandSource,reviewedProductionSource,reviewedWarmupOwnerSource,productionProjectionInputs} from './productionSourceProjection.test-support.ts';
import gpuCandidate from '../../scripts/gpu-candidate-source-projection-20261210.json' with {type:'json'};
import warmupOwner from '../../scripts/warmup-owner-source-projection-20261211.json' with {type:'json'};

const bytes=await readFile(new URL('../../public/belle/waterfront-detail.glb',import.meta.url));
const hash=data=>createHash('sha256').update(data).digest('hex');
const rawView=view=>Buffer.from(view.buffer,view.byteOffset,view.byteLength);
const sourceJson=()=>JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
const originalJson=sourceJson();
// Source bytes are the original asset served in both native #262 variants.
assert.equal(hash(bytes),'7d2f69c2a121247643d4b67e0f21c301120ce39add37b1d178f0365a646a0e31');

async function load({barrier=true,order=[0,1],rejectIndex,mutate}={}){
 const loader=new GLTFLoader(),releases=new Map(),requested=[],textures=[0,1].map(i=>new T.Texture({data:Uint8Array.from([i,31,89,255]),width:1,height:1}));
 let parser,originalCallbacks;
 loader.register(p=>{
  parser=p;originalCallbacks={getDependency:p.getDependency,getDependencies:p.getDependencies,assignFinalMaterial:p.assignFinalMaterial};
  return {name:'controlled-original-image-completion',loadTexture(index){
   requested.push(index);return new Promise((resolve,reject)=>releases.set(index,{resolve:()=>resolve(textures[index]),reject}));
  }};
 });
 if(barrier)loader.register(waterfrontMaterialReadiness);
 // Catch immediately so an intentional early source error never becomes an unhandled rejection.
 const loading=loader.parseAsync(Uint8Array.from(bytes).buffer,'').then(gltf=>({gltf}),error=>({error}));
 for(let i=0;releases.size<2&&i<100;i++)await tick();
 assert.deepEqual(requested,[0,1],'Both original images start once before either is released');
 const failure=new Error('original controlled texture failure');
 if(mutate)mutate(parser);
 for(const index of order){
  if(index===rejectIndex)releases.get(index).reject(failure);else releases.get(index).resolve();
  await tick();
 }
 const result=await loading;
 assert.equal(parser.getDependency,originalCallbacks.getDependency);
 assert.equal(parser.getDependencies,originalCallbacks.getDependencies);
 assert.equal(parser.assignFinalMaterial,originalCallbacks.assignFinalMaterial);
 assert.deepEqual(requested,[0,1]);
 return {...result,parser,textures,requested,failure};
}

function value(v){
 if(v===null||v===undefined||typeof v!=='object')return v;
 if(ArrayBuffer.isView(v))return {type:v.constructor.name,bytes:v.byteLength,sha256:hash(rawView(v))};
 if(v.toArray&&(v.isColor||v.isVector2||v.isVector3||v.isVector4||v.isEuler||v.isQuaternion||v.isMatrix3||v.isMatrix4))return v.toArray();
 if(Array.isArray(v))return v.map(value);
 const identity=v.isMaterial||v.isTexture||v.isSource;
 return Object.fromEntries(Object.keys(v).sort().filter(k=>!(identity&&['id','uuid'].includes(k))).map(k=>[k,value(v[k])]));
}
function geometry(g){
 return {index:g.index?{type:g.index.array.constructor.name,itemSize:g.index.itemSize,count:g.index.count,normalized:g.index.normalized,sha256:hash(rawView(g.index.array))}:null,
  attributes:Object.fromEntries(Object.entries(g.attributes).map(([name,a])=>[name,{type:a.array.constructor.name,itemSize:a.itemSize,count:a.count,normalized:a.normalized,usage:a.usage,gpuType:a.gpuType,sha256:hash(rawView(a.array))}])),
  groups:g.groups,drawRange:g.drawRange,boundingBox:value(g.boundingBox),boundingSphere:value(g.boundingSphere),morphTargetsRelative:g.morphTargetsRelative,morphAttributes:value(g.morphAttributes)};
}
function receipt(gltf){
 const rows=[];gltf.scene.traverse(o=>rows.push({name:o.name,type:o.type,parent:o.parent?.name??null,children:o.children.map(x=>x.name),
  matrix:o.matrix.toArray(),matrixWorld:o.matrixWorld.toArray(),matrixAutoUpdate:o.matrixAutoUpdate,matrixWorldAutoUpdate:o.matrixWorldAutoUpdate,
  visible:o.visible,renderOrder:o.renderOrder,layers:o.layers.mask,castShadow:o.castShadow,receiveShadow:o.receiveShadow,frustumCulled:o.frustumCulled,
  callbacks:[o.onBeforeRender,o.onAfterRender,o.onBeforeShadow,o.onAfterShadow],
  ...(o.isMesh?{geometry:geometry(o.geometry),material:value(o.material),materialCallbacks:[o.material.onBeforeCompile,o.material.onBeforeRender,o.material.customProgramCacheKey]}:{})}));
 return rows;
}
function nativeOrder(gltf){
 const list=WebGLRenderList();list.init();
 gltf.scene.traverse(o=>{if(o.isMesh)list.push(o,o.geometry,o.material,0,0,null);});
 list.sort();return list.opaque.map(r=>r.object.name);
}
const concrete='Waterfront_264325541_0_Pier_aggregate_concrete_Higgsfield';
const timber='Waterfront_264325541_0_Pier_weathered_timber_Higgsfield';

test('the unchanged loader reproduces the native concrete/timber order reversal from image completion alone',async()=>{
 const a=await load({barrier:false,order:[0,1]}),b=await load({barrier:false,order:[1,0]});
 assert.ifError(a.error);assert.ifError(b.error);
 assert.deepEqual(receipt(a.gltf),receipt(b.gltf),'The controlled race changes no geometry/material/transform/shadow/callback content');
 const aa=nativeOrder(a.gltf),bb=nativeOrder(b.gltf);
 assert.equal(aa.length,32);assert(aa.indexOf(concrete)<aa.indexOf(timber));assert(bb.indexOf(timber)<bb.indexOf(concrete));
 assert.notDeepEqual(aa,bb);
});

test('both image completion orders retain the full original 32-mesh baseline order and exact object content',async()=>{
 const baseline=await load({barrier:false,order:[0,1]});assert.ifError(baseline.error);
 for(const order of [[0,1],[1,0]]){
  const candidate=await load({order});assert.ifError(candidate.error);
  assert.deepEqual(nativeOrder(candidate.gltf),nativeOrder(baseline.gltf));
  assert.deepEqual(receipt(candidate.gltf),receipt(baseline.gltf));
  assert.deepEqual(candidate.parser.json,originalJson,'Preparation must not rewrite source declarations');
 }
});

test('preparation retains original cached node, mesh, geometry, clone-material and texture identities',async()=>{
 const result=await load({order:[1,0]});assert.ifError(result.error);
 const {gltf,parser,textures}=result,shared=new Map();
 for(let i=0;i<32;i++){
  const node=await parser.getDependency('node',i),mesh=await parser.getDependency('mesh',i);
  assert.equal(node,gltf.scene.children[i]);assert.equal(mesh,node);
  const materialIndex=parser.associations.get(mesh.material).materials;
  if(shared.has(materialIndex))assert.equal(shared.get(materialIndex),mesh.material);else shared.set(materialIndex,mesh.material);
  assert.equal(mesh.onBeforeRender,T.Object3D.prototype.onBeforeRender);assert.equal(mesh.onAfterRender,T.Object3D.prototype.onAfterRender);
  assert.equal(mesh.material.onBeforeCompile,T.Material.prototype.onBeforeCompile);
  const mapIndex=originalJson.materials[materialIndex].pbrMetallicRoughness?.baseColorTexture?.index;
  if(mapIndex!==undefined)assert.equal(mesh.material.map,textures[mapIndex]);
 }
 const before=receipt(gltf);await parser.getDependencies('scene');await parser.getDependencies('node');
 assert.deepEqual(receipt(gltf),before);assert.equal(shared.size,8);
});

test('loading consumes the same random-call count before subsequent world construction',async()=>{
 const original=Math.random,counts=[];
 try{
  for(const barrier of [false,true])for(const order of [[0,1],[1,0]]){
   let calls=0;Math.random=()=>{calls++;return original();};
   const result=await load({barrier,order});assert.ifError(result.error);counts.push(calls);
  }
 }finally{Math.random=original;}
 assert(counts[0]>0);assert.deepEqual(counts,[counts[0],counts[0],counts[0],counts[0]]);
});

for(const rejectIndex of [0,1])test('original image '+rejectIndex+' rejection propagates unchanged without retry or replacement',async()=>{
 for(const barrier of [false,true]){
  const result=await load({barrier,rejectIndex,order:[rejectIndex,1-rejectIndex]});assert.equal(result.error,result.failure);
 }
});

test('source mutation during asynchronous preparation fails instead of accepting a stale preparation plan',async()=>{
 const result=await load({mutate:parser=>{parser.json.materials[1].name+=' changed';}});
 assert.match(result.error?.message??'',/Waterfront source or dependency owner changed/);
});

function mock(json){
 const calls=[];const parser={json,getDependency(type,index){calls.push([type,index]);return Promise.resolve({});},getDependencies(type){calls.push([type]);return Promise.resolve([]);}};
 return {parser,calls};
}
test('the boundary requests only original reachable plain nodes and both original cached images',async()=>{
 const {parser,calls}=mock(sourceJson());await waterfrontMaterialReadiness(parser).beforeRoot();
 assert.deepEqual(calls,[...originalJson.nodes.map((node,i)=>[node,i]).filter(([node])=>!originalJson.materials[originalJson.meshes[node.mesh].primitives[0].material].pbrMetallicRoughness?.baseColorTexture).map(([,i])=>['node',i]),['texture']]);
});

test('unrelated assets, unreferenced textures and unsupported scene/extension shapes preserve the original loader path',()=>{
 const changes=[j=>{j.nodes[0].name='Other asset';},j=>{j.textures.push({...j.textures[0]});},j=>{j.scenes.push({nodes:[]});},j=>{j.nodes[0].children=[1];},j=>{j.nodes[0].skin=0;},j=>{j.materials[1].extensions={KHR_materials_transmission:{transmissionFactor:1}};},j=>{j.images[0]={uri:'remote.jpg'};},j=>{j.meshes[0].primitives[0].targets=[];},j=>{j.scenes[0].nodes.reverse();}];
 for(const change of changes){const json=sourceJson();change(json);const {parser,calls}=mock(json);assert.equal(waterfrontMaterialReadiness(parser).beforeRoot(),null);assert.deepEqual(calls,[]);}
});

test('dependency owner replacement during preparation is rejected without restoring over another owner',async()=>{
 const {parser}=mock(sourceJson()),plugin=waterfrontMaterialReadiness(parser),completion=plugin.beforeRoot();
 const replacement=()=>Promise.resolve({});parser.getDependency=replacement;
 await assert.rejects(completion,/dependency owner changed/);assert.equal(parser.getDependency,replacement);
});

test('the declared registration and staged foliage option preserve every original world authority byte',async()=>{
 const world=await readFile(new URL('./world.ts',import.meta.url)),helper=await readFile(new URL('./waterfrontMaterialReadiness.ts',import.meta.url));
 const original=originalWorldAuthoritySource(world,helper);
 assert.equal(createHash('sha1').update(Buffer.from('blob '+original.length+'\0')).update(original).digest('hex'),'5dd2bdc7dc7b8703eb7f5bed184d5e7543f11bc2');
 assert(!original.toString().includes('waterfrontMaterialReadiness'));
});

test('source conservation rejects changes to the world, staged foliage option, registration and helper',async()=>{
 const world=await readFile(new URL('./world.ts',import.meta.url)),helper=await readFile(new URL('./waterfrontMaterialReadiness.ts',import.meta.url)),text=world.toString();
 const addition="import {waterfrontMaterialReadiness} from './waterfrontMaterialReadiness.ts';\n";
 for(const changed of [text.replace('roughness=.8','roughness=.7'),text.replace(addition,''),text.replace(addition,addition+addition),
  text.replace("from './waterfrontMaterialReadiness.ts'","from './unreviewed-readiness.ts'"),
  text.replace('.register(waterfrontMaterialReadiness)','.register(otherReadiness)'),text.replace('.register(waterfrontMaterialReadiness)',''),
  text.replace('antialias===false);','antialias===true);')]){
  assert.notEqual(changed,text,'Negative control must actually mutate source');
  assert.throws(()=>originalWorldAuthoritySource(Buffer.from(changed),helper),/Exact reviewed world/);
 }
 const historical=historicalCollisionSource('src/belle/world.ts',world).toString();
 for(const [from,to] of [
  ['compactMultisampledLeaves=false','compactMultisampledLeaves=true'],
  ['antialias===false,compactMultisampledLeaves);','antialias===false,!compactMultisampledLeaves);'],
 ]){
  const changed=historical.replace(from,to);
  assert.notEqual(changed,historical,'Historical negative control must actually mutate source');
  assert.throws(()=>historicalWorldAuthoritySource(Buffer.from(changed),helper),/Exact reviewed world/);
 }
 assert.throws(()=>originalWorldAuthoritySource(world,Buffer.concat([helper,Buffer.from('\n')])),/Exact reviewed readiness helper/);
});


test('wildlife source projection retains both prior integrated and archived authority digests',async()=>{
 const world=await readFile(new URL('./world.ts',import.meta.url)),rules=await readFile(new URL('./realisticMaterialRules.ts',import.meta.url));
 const original=wildlifeOriginalIntegratedSource('src/belle/world.ts',world);
 assert.equal(collisionSourceBlob(original),'0c85e9069a4d098640af7ad2f0bd49b87d3b6c85');
 assert.deepEqual(wildlifeOriginalIntegratedSource('src/belle/world.ts',original),original);
 assert.equal(collisionSourceBlob(historicalCollisionSource('src/belle/world.ts',original)),'d5c61693b4c4cd4be9e7d580f2942b5a958338f1');
 assert.equal(collisionSourceBlob(historicalCollisionSource('src/belle/world.ts',world)),'d5c61693b4c4cd4be9e7d580f2942b5a958338f1');
 const originalRules=wildlifeOriginalIntegratedSource('src/belle/realisticMaterialRules.ts',rules);
 assert.equal(collisionSourceBlob(originalRules),'47068285e0826fbd22be49a2fa088dc26e3da37e');
 assert.deepEqual(wildlifeOriginalIntegratedSource('src/belle/realisticMaterialRules.ts',originalRules),originalRules);
 const archivedRules=historicalCollisionSource('src/belle/realisticMaterialRules.ts',originalRules);
 assert.equal(collisionSourceBlob(archivedRules),'c85cc79587896033eadebe8a16479590726cdf86');
 assert.deepEqual(historicalCollisionSource('src/belle/realisticMaterialRules.ts',rules),archivedRules);
 assert.deepEqual(historicalCollisionSource('src/belle/realisticMaterialRules.ts',archivedRules),archivedRules);
});

test('wildlife projection rejects undeclared changes in every added world integration region and fur rule',async()=>{
 const world=await readFile(new URL('./world.ts',import.meta.url)),helper=await readFile(new URL('./waterfrontMaterialReadiness.ts',import.meta.url)),source=world.toString();
 for(const [from,to] of [
  ["from './islandWildlife.ts'","from './other-wildlife.ts'"],
  ["from './nativeFish.ts'","from './other-fish.ts'"],
  ["from './displayedWater.ts'","from './other-water.ts'"],
  ["VITE_BELLE_WILDLIFE_PREVIEW==='1'","VITE_BELLE_WILDLIFE_PREVIEW!=='0'"],
  ['{shoreline:true}','{shoreline:false}'],
  ['addNativeFish(scene,data,terrain,water.beachShelf)','addNativeFish(scene,data,terrain,otherShelf)'],
  ['addIslandWildlife(scene,data,terrain,nature.treeSites)','addIslandWildlife(scene,data,terrain,[])'],
  ['nativeFish?.setQuality(q);wildlife?.setQuality(q);','nativeFish?.setQuality(q);'],
  ['present?.chasing?present:null','present'],
  ['threats:wildlifeThreats','threats:[]'],
  ['wildlife?.getTargets()??[]','[]'],
  ['updateWildlife(time,x,z,camera,running);',''],
  ['shoreline:water.beachStats','shoreline:null'],
  ['fauna:wildlife?.stats','fauna:null'],
 ]){
  const changed=source.replace(from,to);assert.notEqual(changed,source,'Wildlife negative control must mutate '+from);
  assert.throws(()=>originalWorldAuthoritySource(Buffer.from(changed),helper),/Exact reviewed world wildlife integration/);
 }
 const rules=await readFile(new URL('./realisticMaterialRules.ts',import.meta.url)),changed=rules.toString().replace('|deer fur','|deer');assert.notEqual(changed,rules.toString());
 assert.throws(()=>historicalCollisionSource('src/belle/realisticMaterialRules.ts',Buffer.from(changed)),/Exact reviewed wildlife source/);
 const priorRules=wildlifeOriginalIntegratedSource('src/belle/realisticMaterialRules.ts',rules).toString(),changedPrior=priorRules.replace('DYC navy hull','DYC unreviewed hull');assert.notEqual(changedPrior,priorRules);
 assert.throws(()=>historicalCollisionSource('src/belle/realisticMaterialRules.ts',Buffer.from(changedPrior)),/Exact reviewed wildlife source/);
});

test('exact rock support projection preserves each previous collider authority and rejects undeclared edits',async()=>{
 const inputs=[
  ['src/belle/geology.ts','132aea2f4fd09b5a0be4a1a6fa15e35e13482edd','b9a9f71c5c39afd492d4d62863f29ac74e54b2a8',[
   ["from './rockContacts.ts'","from './unreviewedContacts.ts'"],
   ['new Float32Array(dummy.matrix.elements)','new Float64Array(dummy.matrix.elements)'],
   ["contacts.setProfile(allowReview&&quality==='high'&&review?'review':'fallback')","contacts.setProfile('review')"],
   ['radius:b.radius*.78','radius:b.radius*.01'],
  ]],
  ['src/belle/terrain.ts','46894b4075d9a0877c150d60811e29fbb78ba4d4','41726e77171ac9e866510b169927e935d6dfefaf',[
   ['if(supportRocks.some(p=>p.x===b.x&&p.z===b.z))continue;','if(true)continue;'],
   ['return this.boulderBlockedWithSupport(x,z,margin,supportRocks)||','return false||'],
   ['this.flightSolids.ray(o,d,max,half,supportRocks)','this.flightSolids.ray(o,d,max,half,[])'],
   ['this.boulderBlocked(x,z,margin)||','false||'],
  ]],
  ['src/belle/flightCollision.ts','48d617995b7e7ce20c912989eb6ed019414b06c9','48d617995b7e7ce20c912989eb6ed019414b06c9',[
   ["s.kind==='rock'&&supportRocks?.some(p=>p.x===s.x&&p.z===s.z)",'supportRocks?.length'],
   ['const r=s.radius+half','const r=half'],
  ]],
 ];
 for(const [file,previous,archived,mutations]of inputs){
  const raw=await readFile(new URL('../../'+file,import.meta.url)),prior=wildlifeOriginalIntegratedSource(file,raw);
  assert.equal(collisionSourceBlob(prior),previous);assert.deepEqual(wildlifeOriginalIntegratedSource(file,prior),prior);
  assert.equal(collisionSourceBlob(historicalCollisionSource(file,raw)),archived);
  assert.equal(collisionSourceBlob(historicalCollisionSource(file,prior)),archived);
  const source=raw.toString();
  for(const [from,to]of mutations){const changed=source.replace(from,to);assert.notEqual(changed,source,'Rock negative control must mutate '+file+' '+from);assert.throws(()=>historicalCollisionSource(file,Buffer.from(changed)),/Exact reviewed wildlife source/);}
 }
});

const mergedParentPins=[
 ['src/belle/flightCollision.ts','cdb6976473be63a7f9ac029ea388b6c4e7778d4d','6e55b8ff1ca3f76e6bb1fd744517bfa85e1878ce','36c3ec476412fb88e3924163c3c396712146221a','48d617995b7e7ce20c912989eb6ed019414b06c9'],
 ['src/belle/terrain.ts','a9e34bcec9fd80bc8681871989df80401efb8d49','553a83fdb1e42fb98c2b21a8a8e34e8708bc84d2','59db8396ae2e6b6997b5b99b1a513eec096c5bff','41726e77171ac9e866510b169927e935d6dfefaf'],
 ['src/belle/world.ts','17a528e1bafc7180e0bd7d14f1b4548e2a41b9f4','b599e78984f1863b07bfbc34638be6fd71dfc555','779b1b05b8be8229639d1f6013ff8f93d346154a','d5c61693b4c4cd4be9e7d580f2942b5a958338f1'],
];

test('the exact merged collision and world bytes recover both parents and the same unchanged historical authority',async()=>{
 for(const [file,mergedPin,branchPin,mainPin,historicalPin]of mergedParentPins){
  const raw=await readFile(new URL('../../'+file,import.meta.url)),saved=Buffer.from(raw);
  // Only the exact known additive autonomous world may be projected back to
  // the previously pinned merged source; unrelated edits remain disallowed.
  assert.equal(collisionSourceBlob(reviewedAutonomousWorldSource(file,raw)),mergedPin,file+' exact reviewed merge');
  const historical=historicalCollisionSource(file,raw);
  assert.equal(collisionSourceBlob(historical),historicalPin);
  for(const [parent,pin]of [['branch',branchPin],['main',mainPin]]){
   const source=mergedParentSource(file,raw,parent);
   assert.equal(collisionSourceBlob(source),pin,file+' exact '+parent+' source');
   assert.deepEqual(historicalCollisionSource(file,source),historical,file+' identical historical bytes through '+parent);
  }
  assert.deepEqual(raw,saved,'Source reconstruction cannot mutate '+file);
 }
});

test('merged source qualification rejects undeclared changes in both companion policies and both world paths',async()=>{
 const mutations={
  'src/belle/flightCollision.ts':[
   ['supportRocks===true','supportRocks===false'],
   ["if(walkRocks&&(s.kind==='rock'||this.gates.get(s)?.open===1))continue;","if(walkRocks)continue;"],
   ['this.gates.get(s)?.open===1','this.gates.get(s)?.open!==0'],
  ],
  'src/belle/terrain.ts':[
   ['this.obstacleRay(o,d,max,half,true,this.boxes,this.deckSegments,true)','this.obstacleRay(o,d,max,half,true,this.boxes,this.deckSegments,false)'],
   ['this.obstacleRay(o,d,max,half,true,this.boxes,this.deckSegments,supportRocks)','this.obstacleRay(o,d,max,half,true,this.boxes,this.deckSegments,[])'],
  ],
  'src/belle/world.ts':[
   ['wildlifePreview?createPreviewWater','true?createPreviewWater'],
   ['createWater(scene,renderer,data,terrain,poly,true)','createWater(scene,renderer,data,terrain,poly,false)'],
   ['mirrorBridge(camera,skyLight.sun,quality.effective,quality.ultraActive);',''],
   ['updateReleasedWildlife(time,x,z,camera);',''],
  ],
 };
 for(const [file]of mergedParentPins){
  const raw=await readFile(new URL('../../'+file,import.meta.url)),source=raw.toString();
  const changed=[Buffer.concat([raw,Buffer.from('\n')])];
  for(const [from,to]of mutations[file]){const text=source.replace(from,to);assert.notEqual(text,source,'Merged negative control must mutate '+file+' '+from);changed.push(Buffer.from(text));}
  for(const bytes of changed){
   for(const parent of ['branch','main'])assert.throws(()=>mergedParentSource(file,bytes,parent),/Exact reviewed merged source/);
   assert.throws(()=>wildlifeOriginalIntegratedSource(file,bytes),/Exact reviewed (world wildlife integration|wildlife source)/);
   assert.throws(()=>historicalCollisionSource(file,bytes),/Exact reviewed (world wildlife integration|wildlife source)/);
  }
 }
});

test('warmup ownership additions reconstruct exact prior world and reject every edit or unknown byte',async()=>{
 const file='src/belle/world.ts';
 assert.deepEqual(Object.keys(warmupOwner.inputs),[file],'The ownership receipt has no other source authority');
 const pin=warmupOwner.inputs[file],raw=reviewedWoodlandSource(file,await readFile(new URL('../../'+file,import.meta.url))),original=Buffer.from(raw);
 assert.equal(pin.previousBlob,'f6123b75ea02179f08f5aa3e7fdbf4b12c456833','Previous world authority is immutable');
 assert.equal(pin.previousBlob,productionProjectionInputs[file].integratedBlob,'Ownership/production pin chain');
 assert.equal(gpuCandidate.inputs[file],undefined,'Ownership and GPU receipts have separate raw inputs');
 assert.equal(collisionSourceBlob(raw),pin.integratedBlob,'Exact reviewed ownership source');
 let cursor=0;const sections=[];
 for(const [index,edit] of pin.edits.entries()){
  assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=raw.length,'Valid ownership edit '+index);
  assert.equal(Buffer.byteLength(edit.currentText),edit.length,'Exact ownership byte length '+index);
  assert.deepEqual(raw.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'Exact ownership preimage '+index);
  sections.push(raw.subarray(cursor,edit.offset),Buffer.from(edit.previousText));cursor=edit.offset+edit.length;
  // A removed span has no current preimage: mutate its insertion boundary.
  const mutated=Buffer.from(raw),offset=Math.min(edit.offset,raw.length-1);mutated[offset]^=1;
  assert.notDeepEqual(mutated,raw,'Ownership negative control changes bytes '+index);
  assert.deepEqual(reviewedWarmupOwnerSource(file,mutated),mutated,'Changed ownership edit cannot qualify '+index);
  assert.deepEqual(reviewedProductionSource(file,mutated),mutated,'Changed ownership edit cannot enter prior projections '+index);
  assert.throws(()=>mergedParentSource(file,mutated,'main'),/Exact reviewed merged source/);
 }
 sections.push(raw.subarray(cursor));const restored=Buffer.concat(sections);
 assert.equal(collisionSourceBlob(restored),pin.previousBlob,'Independently reconstructed previous world');
 assert.deepEqual(reviewedWarmupOwnerSource(file,raw),restored,'Helper preserves every reconstructed byte');
 assert.deepEqual(reviewedWarmupOwnerSource(file,restored),restored,'Previous source is not projected again');
 assert.deepEqual(reviewedWarmupOwnerSource('src/belle/unreviewed.ts',raw),raw,'Unknown file cannot use the receipt');
 const untouched=Buffer.from(raw);untouched[0]^=1;
 assert(pin.edits.every(edit=>edit.offset>0),'Unknown-byte control lies outside every reviewed edit');
 for(const mutated of [untouched,Buffer.concat([raw,Buffer.from('\n')])]){
  assert.deepEqual(reviewedWarmupOwnerSource(file,mutated),mutated,'Unknown ownership input remains unqualified');
  assert.deepEqual(reviewedProductionSource(file,mutated),mutated,'Unknown ownership input cannot enter prior projections');
  assert.throws(()=>mergedParentSource(file,mutated,'main'),/Exact reviewed merged source/);
 }
 assert.deepEqual(raw,original,'Ownership projection cannot mutate the runtime source');
});

test('autonomous additions reconstruct exact original world and reject every unpinned change',async()=>{
 const world=await readFile(new URL('./world.ts',import.meta.url));
 assert.equal(collisionSourceBlob(reviewedWarmupOwnerSource('src/belle/world.ts',world)),productionProjectionInputs['src/belle/world.ts'].integratedBlob);
 const prior=reviewedProductionSource('src/belle/world.ts',world);
 assert.equal(collisionSourceBlob(prior),AUTONOMOUS_WORLD_INTEGRATED_BLOB);
 const restored=reviewedAutonomousWorldSource('src/belle/world.ts',world);
 assert.equal(collisionSourceBlob(restored),AUTONOMOUS_WORLD_PREVIOUS_BLOB);
 assert.notDeepEqual(restored,world,'Autonomous additions remain active in the game');
 assert.deepEqual(reviewedAutonomousWorldSource('src/belle/world.ts',restored),restored,
  'Previously reviewed world remains unchanged');
 for(const [from,to] of [
  ['AutonomousUnicyclist','UnauthorizedUnicyclist'],
  ['preloadUnicyclist:()=>unicyclist.preload()','preloadUnicyclist:()=>Promise.resolve()'],
  ['await warmLandmarkPrograms(renderer,root,view,scene);',''],
  ["from './autonomousJetsonPatrol.ts'","from './fakePatrol.ts'"],
  ['roadFleetVehicles??[]','[]'],
  ["has('check')","has('ignore-safety')"],
  ['updateWildlife(time,x,z,camera,running);',''],
  ['mirrorBridge(camera,skyLight.sun,quality.effective,quality.ultraActive);',''],
  ['renderer.shadowMap.needsUpdate=true','renderer.shadowMap.needsUpdate=false'],
 ]){
  const changed=world.toString().replace(from,to);
  assert.notEqual(changed,world.toString(),'Mutation must be meaningful: '+from);
  const candidate=Buffer.from(changed);
  assert.notEqual(collisionSourceBlob(candidate),AUTONOMOUS_WORLD_INTEGRATED_BLOB);
  assert.throws(()=>mergedParentSource('src/belle/world.ts',candidate,'main'),/Exact reviewed merged source/);
 }
});

test('exact production additions reconstruct their prior pinned bytes and never accept unknown source',async()=>{
 for(const [file,pin] of Object.entries(productionProjectionInputs)){
  const current=await readFile(new URL('../../'+file,import.meta.url)),original=Buffer.from(current);
  const raw=reviewedIpadStartupSource(file,reviewedTerrainBoundsSource(file,current));
  // A reviewed candidate must pass both exact historical source identities.
  // Independently reconstruct the intervening bytes before testing the old pin.
  const candidate=gpuCandidate.inputs[file];
  let productionRaw=reviewedWarmupOwnerSource(file,raw);
  if(candidate){
   assert.equal(collisionSourceBlob(raw),candidate.integratedBlob,'Raw GPU candidate source '+file);
   assert.equal(candidate.previousBlob,pin.integratedBlob,'GPU/production pin chain '+file);
   let cursor=0;const sections=[];
   for(const edit of candidate.edits){
    assert(Number.isSafeInteger(edit.offset)&&Number.isSafeInteger(edit.length)&&edit.length>=0&&edit.offset>=cursor&&edit.offset+edit.length<=raw.length);
    assert.deepEqual(raw.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText),'GPU candidate preimage '+file);
    sections.push(raw.subarray(cursor,edit.offset),Buffer.from(edit.previousText));cursor=edit.offset+edit.length;
    if(edit.length){
     const mutated=Buffer.from(raw);mutated[edit.offset]^=1;
     assert.deepEqual(reviewedProductionSource(file,mutated),mutated,'Unknown GPU preimage cannot qualify '+file);
    }
   }
   sections.push(raw.subarray(cursor));productionRaw=Buffer.concat(sections);
   assert.equal(collisionSourceBlob(productionRaw),candidate.previousBlob,'Exact intermediate source '+file);
  }
  assert.equal(collisionSourceBlob(productionRaw),pin.integratedBlob,'Raw reviewed production source '+file);
  assert.equal(collisionSourceBlob(reviewedProductionSource(file,productionRaw)),pin.previousBlob,'Original production-only projection '+file);
  const projected=reviewedProductionSource(file,current);
  assert.equal(collisionSourceBlob(projected),pin.previousBlob,'Original reviewed source '+file);
  assert.deepEqual(current,original);
  const changed=Buffer.concat([current,Buffer.from('\n')]);
  assert.deepEqual(reviewedProductionSource(file,changed),changed,'Unknown input must remain unqualified '+file);
  for(const edit of pin.edits){
   if(!edit.length)continue;
   const mutated=Buffer.from(productionRaw);mutated[edit.offset]^=1;
   assert.deepEqual(reviewedProductionSource(file,mutated),mutated,'Changed preimage cannot qualify '+file);
  }
 }
});

test('only exact forest staging and gate edits reconstruct the previous production sources',async()=>{
 const previous={'src/belle/flightCollision.ts':'cdb6976473be63a7f9ac029ea388b6c4e7778d4d','src/belle/world.ts':warmupOwner.inputs['src/belle/world.ts'].integratedBlob};
 assert.deepEqual(Object.keys(woodland.inputs),Object.keys(previous));
 for(const [file,pin] of Object.entries(woodland.inputs)){
  const raw=reviewedRiverSource(file,await readFile(new URL('../../'+file,import.meta.url)));
  assert.equal(collisionSourceBlob(raw),pin.integratedBlob);
  assert.equal(pin.previousBlob,previous[file]);
  const restored=reviewedWoodlandSource(file,raw);
  assert.equal(collisionSourceBlob(restored),previous[file]);
  assert.deepEqual(reviewedWoodlandSource(file,restored),restored);
  for(const offset of [...pin.edits.map(e=>e.offset),raw.length-1]){
   const mutated=Buffer.from(raw);mutated[offset]^=1;
   assert.deepEqual(reviewedWoodlandSource(file,mutated),mutated);
   assert.throws(()=>mergedParentSource(file,mutated,'main'),/Exact reviewed merged source/);
  }
 }
});

test('the iPad startup edits preserve exact historical inputs and reject mutations',async()=>{
 for(const [file,pin] of Object.entries(ipadStartup.inputs)){
  const raw=reviewedUltraWorldSource(file,await readFile(new URL('../../'+file,import.meta.url)));
  assert.equal(collisionSourceBlob(raw),pin.integratedBlob,file);
  const previous=reviewedIpadStartupSource(file,raw);
  assert.equal(collisionSourceBlob(previous),pin.previousBlob,file);
  assert.deepEqual(reviewedIpadStartupSource(file,previous),previous);
  for(const offset of [0,...pin.edits.map(edit=>edit.offset),raw.length-1]){
   const mutated=Buffer.from(raw);mutated[offset]^=1;
   assert.deepEqual(reviewedIpadStartupSource(file,mutated),mutated);
  }
 }
});

test('only the five river exploration additions reconstruct the exact shoreline world',async()=>{
 const file='src/belle/world.ts',pin=exploration.inputs[file];
 const raw=reviewedIpadStartupSource(file,await readFile(new URL('../../'+file,import.meta.url)));
 assert.deepEqual(Object.keys(exploration.inputs),[file]);
 assert.equal(collisionSourceBlob(raw),pin.integratedBlob);
 assert.equal(pin.previousBlob,shore.inputs[file].integratedBlob);
 assert.equal(pin.edits.length,5);
 assert(pin.edits.every(edit=>edit.previousText===''&&edit.length>0));
 const restored=reviewedExplorationSource(file,raw);
 assert.equal(collisionSourceBlob(restored),pin.previousBlob);
 assert.deepEqual(reviewedExplorationSource(file,restored),restored);
 for(const offset of [0,...pin.edits.flatMap(e=>[e.offset-1,e.offset,e.offset+e.length-1,e.offset+e.length]),raw.length-1]){
  const mutated=Buffer.from(raw);mutated[offset]^=1;
  assert.deepEqual(reviewedExplorationSource(file,mutated),mutated);
  assert.deepEqual(reviewedProductionSource(file,mutated),mutated);
  assert.throws(()=>mergedParentSource(file,mutated,'main'),/Exact reviewed merged source/);
 }
});

test('only the shoreline loader scene argument reconstructs the exact river source',async()=>{
 const file='src/belle/world.ts',pin=shore.inputs[file];
 assert.deepEqual(Object.keys(shore.inputs),[file]);
 assert.deepEqual(pin.edits,[{offset:9520,length:6,currentText:',scene',previousText:''}]);
 const raw=reviewedExplorationSource(file,await readFile(new URL('../../'+file,import.meta.url)));
 assert.equal(collisionSourceBlob(raw),pin.integratedBlob);
 assert.equal(pin.previousBlob,river.inputs[file].integratedBlob);
 const restored=reviewedShoreSource(file,raw);
 assert.equal(collisionSourceBlob(restored),pin.previousBlob);
 assert.deepEqual(restored,Buffer.from(raw.toString().replace('loadShoreRockSkins(renderer,scene)','loadShoreRockSkins(renderer)')));
 for(const offset of [0,9519,9520,9521,9522,9523,9524,9525,9526,raw.length-1]){
  const mutated=Buffer.from(raw);mutated[offset]^=1;
  assert.deepEqual(reviewedShoreSource(file,mutated),mutated);
  assert.deepEqual(reviewedProductionSource(file,mutated),mutated);
  assert.throws(()=>mergedParentSource(file,mutated,'main'),/Exact reviewed merged source/);
 }
});

test('only the three reviewed river edits reconstruct the forest world source',async()=>{
 const file='src/belle/world.ts',pin=river.inputs[file];
 assert.deepEqual(Object.keys(river.inputs),[file]);
 assert.equal(pin.edits.length,3);
 const raw=reviewedShoreSource(file,await readFile(new URL('../../'+file,import.meta.url)));
 assert.equal(collisionSourceBlob(raw),pin.integratedBlob);
 assert.equal(pin.previousBlob,woodland.inputs[file].integratedBlob);
 const restored=reviewedRiverSource(file,raw);
 assert.equal(collisionSourceBlob(restored),pin.previousBlob);
 for(const offset of [...pin.edits.map(e=>e.offset),raw.length-1]){
  const mutated=Buffer.from(raw);mutated[offset]^=1;
  assert.deepEqual(reviewedRiverSource(file,mutated),mutated);
  assert.throws(()=>mergedParentSource(file,mutated,'main'),/Exact reviewed merged source/);
 }
});

test('joined island preparation and tablet task dispatch restore only the two reviewed sources',async()=>{
 const expected={
  'src/belle/sceneWarmup.ts':['1808e0a41e21859fd5c242a08082a17bd8f2fc48','5796d58225cdea771951f503e6543fd62d712904',29],
  'src/belle/startupWork.ts':['67c8360449457976c8e2d6d44df65961e71565b0','9c07619b3cb2e2c869fe27ed5ede8145ec325033',1],
 };
 assert.equal(joinedWarmup.version,1);
 assert.deepEqual(Object.keys(joinedWarmup.inputs).sort(),Object.keys(expected).sort());
 for(const [file,[integrated,parent,count]] of Object.entries(expected)){
  const pin=joinedWarmup.inputs[file];
  assert.equal(pin.integratedBlob,integrated,file);
  assert.equal(pin.previousBlob,parent,file);
  assert.equal(parent,(tabletWarmup.inputs[file]??safariProjectionInputs[file]).integratedBlob,file);
  assert.equal(pin.edits.length,count,file);
  const current=reviewedBridgeSource(file,await readFile(new URL('../../'+file,import.meta.url))),saved=Buffer.from(current);
  assert.equal(collisionSourceBlob(current),integrated,file);
  const restored=reviewedJoinedWarmupSource(file,current);
  assert.equal(collisionSourceBlob(restored),parent,file);
  assert.deepEqual(current,saved);
  assert.deepEqual(reviewedJoinedWarmupSource(file,restored),restored);
  for(const other of [...Object.keys(expected),'src/belle/unreviewed.ts']){
   if(other!==file)assert.deepEqual(reviewedJoinedWarmupSource(other,current),current);
  }
  const prior=[reviewedTabletWarmupSource,reviewedSafariSource,reviewedProductionSource];
  for(const project of prior)assert.deepEqual(project(file,current),project(file,restored),file);
  const offsets=new Set([0,current.length-1]);
  for(const edit of pin.edits){
   assert.equal(edit.length,Buffer.byteLength(edit.currentText));
   assert.deepEqual(current.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText));
   for(const edge of [edit.offset,edit.offset+edit.length]){
    if(edge>0)offsets.add(edge-1);
    if(edge<current.length)offsets.add(edge);
   }
  }
  const reject=changed=>{
   assert.notDeepEqual(changed,current);
   for(const project of [reviewedJoinedWarmupSource,...prior])assert.deepEqual(project(file,changed),changed,file);
  };
  reject(Buffer.concat([current,Buffer.from('\n')]));
  reject(current.subarray(0,current.length-1));
  for(const offset of offsets){
   const changed=Buffer.from(current);changed[offset]^=1;
   reject(changed);
  }
  assert.deepEqual(current,saved);
 }
});

test('only the four reviewed tablet warmup edits reconstruct the Safari release bytes',async()=>{
 const file='src/belle/sceneWarmup.ts',pin=tabletWarmup.inputs[file];
 assert.deepEqual(Object.keys(tabletWarmup.inputs),[file]);
 assert.equal(pin.integratedBlob,'5796d58225cdea771951f503e6543fd62d712904');
 assert.equal(pin.previousBlob,'55926eb626631fd7c6e4f14aa80805b9a0463ab2');
 assert.equal(pin.previousBlob,safariProjectionInputs[file].integratedBlob);
 assert.equal(pin.edits.length,4);
 const current=reviewedJoinedWarmupSource(file,await readFile(new URL('./sceneWarmup.ts',import.meta.url))),saved=Buffer.from(current);
 assert.equal(collisionSourceBlob(current),pin.integratedBlob);
 const restored=reviewedTabletWarmupSource(file,current);
 assert.equal(collisionSourceBlob(restored),pin.previousBlob);
 assert.deepEqual(current,saved);
 assert.deepEqual(reviewedTabletWarmupSource(file,restored),restored);
 assert.deepEqual(reviewedTabletWarmupSource('src/belle/unreviewed.ts',current),current);
 assert.deepEqual(reviewedSafariSource(file,current),reviewedSafariSource(file,restored));
 const changes=[Buffer.concat([current,Buffer.from('\n')])];
 for(const edit of pin.edits){
  assert.equal(edit.length,Buffer.byteLength(edit.currentText));
  assert.deepEqual(current.subarray(edit.offset,edit.offset+edit.length),Buffer.from(edit.currentText));
 }
 for(const offset of [0,...pin.edits.flatMap(e=>[e.offset-1,e.offset,e.offset+e.length-1,e.offset+e.length]),current.length-1]){
  const changed=Buffer.from(current);changed[offset]^=1;
  assert.notDeepEqual(changed,current);
  changes.push(changed);
 }
 for(const changed of changes){
  assert.deepEqual(reviewedTabletWarmupSource(file,changed),changed);
  assert.deepEqual(reviewedSafariSource(file,changed),changed);
  assert.deepEqual(reviewedProductionSource(file,changed),changed);
 }
});

test('Jefferson contact bounds project only the exact reviewed terrain to its unmodified parent',async()=>{
 const file='src/belle/terrain.ts',raw=terrainParent(file,await readFile(new URL('./terrain.ts',import.meta.url)),'jefferson'),saved=Buffer.from(raw);
 assert.equal(collisionSourceBlob(raw),'17aa6cc0a7b7588c9f88238fa9a5f9d166ac1f31');
 const parent=reviewedUltraWorldSource(file,raw);
 assert.equal(collisionSourceBlob(parent),'cd9dfde54ce7295293045639f7c731c76d0a53f0');
 assert.deepEqual(raw,saved);
 assert.deepEqual(reviewedUltraWorldSource(file,parent),parent);
 assert.deepEqual(reviewedUltraWorldSource('src/belle/world.ts',raw),raw);
 assert.deepEqual(historicalCollisionSource(file,raw),historicalCollisionSource(file,parent));
 const changes=[Buffer.concat([raw,Buffer.from('\n')]),raw.subarray(0,raw.length-1)];
 for(const {offset,length} of jeffersonTerrain.edits){
  for(const i of [offset,offset+length-1]){
   const mutation=Buffer.from(raw);mutation[i]^=1;changes.push(mutation);
  }
 }
 for(const changed of changes){
  assert.deepEqual(reviewedUltraWorldSource(file,changed),changed);
  assert.deepEqual(reviewedProductionSource(file,changed),changed);
  assert.throws(()=>historicalCollisionSource(file,changed),/Exact reviewed wildlife source/);
 }
});

test('the Safari release restores five exact parent files and rejects every changed edit',async()=>{
 const parents={
  'src/belle/flightCollision.ts':'6fbfbe5d86d92702f633183eb22c0dab09e63498',
  'src/belle/sceneWarmup.ts':'9e21de15712ed280b67aa436900509fbd46fec22',
  'src/belle/startupWork.ts':'76d41c8066146d25e615c83783512ab95dcdf669',
  'src/belle/sunsetGarden.ts':'abb131a970be630de30d4b4c562c3ce9bdce2eeb',
  'src/belle/world.ts':'3a8c066950f3bdf02fece89a0542f10cd9abc146',
 };
 assert.deepEqual(Object.keys(safariProjectionInputs).sort(),Object.keys(parents).sort());
 for(const [file,parent] of Object.entries(parents)){
  const pin=safariProjectionInputs[file],raw=reviewedTabletWarmupSource(file,await readFile(new URL('../../'+file,import.meta.url))),saved=Buffer.from(raw);
  assert.equal(collisionSourceBlob(raw),pin.integratedBlob,file);
  const original=reviewedSafariSource(file,raw);
  assert.equal(collisionSourceBlob(original),parent,file);
  assert.deepEqual(raw,saved);
  assert.deepEqual(reviewedSafariSource(file,original),original);
  assert.deepEqual(reviewedProductionSource(file,raw),reviewedProductionSource(file,original));
  const changed=[Buffer.concat([raw,Buffer.from('\n')])];
  for(const edit of pin.edits){
   const mutation=Buffer.from(raw);
   mutation[edit.offset]^=1;
   changed.push(mutation);
  }
  for(const mutation of changed){
   assert.deepEqual(reviewedSafariSource(file,mutation),mutation);
   assert.deepEqual(reviewedProductionSource(file,mutation),mutation);
   if(file.endsWith('/sunsetGarden.ts'))assert.throws(()=>historicalCollisionSource(file,mutation),/Exact reviewed integrated collision source/);
   if(file.endsWith('/world.ts')||file.endsWith('/flightCollision.ts')){
    assert.throws(()=>historicalCollisionSource(file,mutation),/Exact reviewed (world wildlife integration|wildlife source)/);
   }
  }
 }
});

test('eight Ultra additions reconstruct the exact production world and reject unknown changes before historical replay',async()=>{
 const file='src/belle/world.ts',raw=reviewedSafariSource(file,await readFile(new URL('./world.ts',import.meta.url))),saved=Buffer.from(raw);
 assert.equal(collisionSourceBlob(raw),ultraWorldProjectionInput.integratedBlob);
 const production=reviewedUltraWorldSource(file,raw);
 assert.equal(collisionSourceBlob(production),ultraWorldProjectionInput.previousBlob);
 assert.equal(collisionSourceBlob(production),ipadStartup.inputs[file].integratedBlob);
 assert.deepEqual(raw,saved);assert.deepEqual(reviewedUltraWorldSource(file,production),production);
 assert.equal(collisionSourceBlob(historicalCollisionSource(file,raw)),'d5c61693b4c4cd4be9e7d580f2942b5a958338f1');
 for(const edit of ultraWorldProjectionInput.edits){
  const mutation=Buffer.from(raw);mutation[edit.offset]^=1;
  assert.deepEqual(reviewedUltraWorldSource(file,mutation),mutation,'Unreviewed Ultra preimage must stay unqualified');
  assert.throws(()=>mergedParentSource(file,mutation,'main'),/Exact reviewed merged source/);
  assert.throws(()=>historicalCollisionSource(file,mutation),/Exact reviewed (world wildlife integration|wildlife source)/);
 }
 const changed=Buffer.concat([raw,Buffer.from('\n')]);
 assert.deepEqual(reviewedUltraWorldSource(file,changed),changed);
 assert.throws(()=>historicalCollisionSource(file,changed),/Exact reviewed (world wildlife integration|wildlife source)/);
 const legacyMutation=Buffer.from(production.toString().replace('mirrorBridge(camera,skyLight.sun,quality.effective);',''));
 assert.notDeepEqual(legacyMutation,production);
 assert.throws(()=>mergedParentSource(file,legacyMutation,'main'),/Exact reviewed merged source/);
});
