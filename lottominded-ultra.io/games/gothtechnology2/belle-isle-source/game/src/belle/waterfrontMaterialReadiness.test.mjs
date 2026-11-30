import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {setImmediate as tick} from 'node:timers/promises';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {WebGLRenderList} from 'three/src/renderers/webgl/WebGLRenderLists.js';
import {waterfrontMaterialReadiness} from './waterfrontMaterialReadiness.ts';
import {historicalWorldAuthoritySource,originalWorldAuthoritySource} from './waterfrontMaterialReadiness.test-support.ts';
import {historicalCollisionSource} from './stagedLandmarkCollisionSource.test-support.ts';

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
