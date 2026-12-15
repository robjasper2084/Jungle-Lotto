import {after,before,describe,test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createDeerCoat} from './deerAppearance.mjs';
import {makeDeerBody} from './deerBodyGeometry.mjs';
import {makeHerd,prepareHerd} from './deerHerd.mjs';
import {applyRealisticMaterials,loadRealisticMaterials} from './realisticMaterials.ts';
import {registerSharedGeometryShader} from './sharedGeometryBuffers.ts';
import {hasAtmosphereProgram,registerAtmosphereProgram} from './atmosphereProgramIdentity.ts';

const sha=value=>createHash('sha256').update(value).digest('hex');
const bytes=attribute=>Buffer.from(attribute.array.buffer,attribute.array.byteOffset,attribute.array.byteLength);
const triangles=geometry=>(geometry.index?.count??geometry.attributes.position.count)/3;
const bufferBytes=geometry=>Object.values(geometry.attributes).reduce((n,a)=>n+a.array.byteLength,geometry.index?.array.byteLength??0);
const compile=(material,renderer={})=>{
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};
 material.onBeforeCompile(shader,renderer);return shader;
};
function trackedThree(){
 const resources={geometries:new Map(),materials:new Map()};
 const track=(kind,object)=>{
  if(!resources[kind].has(object)){
   const record={disposed:0};resources[kind].set(object,record);
   object.addEventListener('dispose',()=>record.disposed++);
  }
  return object;
 };
 const types={...T};
 for(const [name,kind] of [['BufferGeometry','geometries'],['SphereGeometry','geometries'],['CylinderGeometry','geometries'],['ConeGeometry','geometries'],['MeshStandardMaterial','materials'],['MeshLambertMaterial','materials']]){
  types[name]=class extends T[name]{constructor(...args){super(...args);track(kind,this);}};
 }
 return {types,resources,track};
}
function residentResources(group){
 const geometries=new Set(),materials=new Set(),skeletons=new Set();
 group.traverse(object=>{
  if(object.geometry)geometries.add(object.geometry);
  if(object.material)for(const material of Array.isArray(object.material)?object.material:[object.material])materials.add(material);
  if(object.skeleton)skeletons.add(object.skeleton);
 });
 return {geometries,materials,skeletons};
}
function geometryReceipt(geometry){
 return {
  attributes:Object.fromEntries(Object.entries(geometry.attributes).sort(([a],[b])=>a.localeCompare(b)).map(([name,a])=>[name,{itemSize:a.itemSize,count:a.count,normalized:a.normalized,type:a.array.constructor.name,sha256:sha(bytes(a))}])),
  index:geometry.index?{count:geometry.index.count,type:geometry.index.array.constructor.name,sha256:sha(bytes(geometry.index))}:null,
  groups:geometry.groups,drawRange:{start:geometry.drawRange.start,count:Number.isFinite(geometry.drawRange.count)?geometry.drawRange.count:'Infinity'}
 };
}

describe('meadow deer appearance and resource contracts',{concurrency:false},()=>{
 let fixture;
 const mockTextures=[];
 before(async()=>{
  // Exercise the actual fur composition with in-memory textures. No browser,
  // image fetch, renderer compilation or GPU timing is part of these tests.
  const previous=T.TextureLoader.prototype.loadAsync;
  T.TextureLoader.prototype.loadAsync=async url=>{
   const texture=new T.Texture({width:1,height:1});texture.name=String(url);mockTextures.push(texture);return texture;
  };
  try{await loadRealisticMaterials({capabilities:{getMaxAnisotropy:()=>1},initTexture(){}});}
  finally{T.TextureLoader.prototype.loadAsync=previous;}
  const tracking=trackedThree(),scene=new T.Scene(),colliders=[];
  const herd=makeHerd({T:tracking.types,scene,terrain:{height:()=>0,flightSolids:{add:collider=>colliders.push(collider)}},mergeGeometries:(parts,...args)=>tracking.track('geometries',mergeGeometries(parts,...args))});
  const near=herd.group.children.filter(object=>object.isSkinnedMesh);
  const far=herd.group.children.filter(object=>object.isMesh&&!object.isSkinnedMesh&&object.material===near[0].material);
  fixture={...tracking,scene,colliders,herd,near,far,resident:residentResources(herd.group)};
 });
 after(()=>{
  if(fixture)for(const resources of Object.values(fixture.resident))for(const resource of resources)resource.dispose();
  for(const texture of mockTextures)texture.dispose();
 });

 test('plain and no-op dressing retain one coat and release the empty staging geometry',t=>{
  for(const dress of [undefined,()=>{}]){
   const tracking=trackedThree();let proxy;
   const coat=createDeerCoat(tracking.types,dress?object=>{proxy=object;dress(object);}:undefined);
   t.after(()=>coat.dispose());
   assert.equal(tracking.resources.geometries.size,1);assert.equal(tracking.resources.materials.size,1);
   assert.equal([...tracking.resources.geometries.values()][0].disposed,1);
   assert.equal(tracking.resources.materials.get(coat).disposed,0);
   if(proxy)assert.equal(Object.keys(proxy.geometry.attributes).length,0);
   assert.equal(coat.name,'White-tailed deer fur coat');assert.equal(coat.roughness,.88);assert.equal(coat.metalness,0);
   assert.equal(coat.side,T.DoubleSide);assert.equal(coat.vertexColors,true);
   const shader=compile(coat);
   assert.equal((shader.fragmentShader.match(/uniform\s+sampler2D\b/g)??[]).length,(T.ShaderLib.standard.fragmentShader.match(/uniform\s+sampler2D\b/g)??[]).length);
   assert.equal(shader.fragmentShader.includes('skinFade'),false);
   assert.equal(coat.customProgramCacheKey(),T.Material.prototype.onBeforeCompile.toString()+'|belle-deer-surface-v2');
  }
 });

 test('dressed clones preserve previous hooks, uniform identity and cache keys',t=>{
  const tracking=trackedThree(),renderer={sentinel:true},profile=new T.Vector3(18,.23,.0018),marker={value:19};
  let original,clone,calls=0,keyCalls=0;
  const coat=createDeerCoat(tracking.types,proxy=>{
   original=proxy.material;clone=original.clone();proxy.material=clone;
   clone.onBeforeCompile=function(shader,received){
    assert.equal(this,clone);assert.equal(received,renderer);calls++;
    shader.vertexShader='// previous vertex hook\n'+shader.vertexShader;
    shader.fragmentShader='// previous fragment hook\n'+shader.fragmentShader;
    shader.uniforms.retained=marker;shader.uniforms.skinProfile={value:profile};
   };
   clone.customProgramCacheKey=function(){assert.equal(this,clone);keyCalls++;return 'prior-fur-key';};
  });
  t.after(()=>coat.dispose());
  assert.equal(coat,clone);assert.equal(tracking.resources.materials.get(original).disposed,1);
  assert.equal(tracking.resources.materials.get(coat).disposed,0);
  const shader=compile(coat,renderer);
  assert.equal(calls,1);assert.equal(shader.uniforms.retained,marker);assert.equal(shader.uniforms.skinProfile.value,profile);
  assert.deepEqual(profile.toArray(),[3,.23,.003]);
  assert(shader.vertexShader.includes('// previous vertex hook'));assert(shader.fragmentShader.includes('// previous fragment hook'));
  assert.equal(coat.customProgramCacheKey(),'prior-fur-key|belle-deer-surface-v2');
  assert.equal(coat.customProgramCacheKey(),'prior-fur-key|belle-deer-surface-v2');assert.equal(keyCalls,1);
 });

 test('failed or array-valued dressing releases original, replacement and staging resources exactly once',()=>{
  for(const fail of [false,true]){
   const tracking=trackedThree();
   assert.throws(()=>createDeerCoat(tracking.types,proxy=>{
    const clone=proxy.material.clone();
    proxy.material=fail?clone:[proxy.material,clone,clone];
    if(fail)throw Error('dresser failed');
   }),fail?/dresser failed/:/retain one standard material/);
   assert.equal(tracking.resources.geometries.size,1);assert.equal(tracking.resources.materials.size,2);
   for(const resources of Object.values(tracking.resources))for(const record of resources.values())assert.equal(record.disposed,1);
  }
 });

 test('deer coat callback provenance preserves known geometry reuse and atmosphere ownership without trusting unknown hooks',t=>{
  const owned=[];t.after(()=>{for(const material of owned)material.dispose();});
  const keep=material=>{owned.push(material);return material;};
  const successorAllowed=material=>{
   const previous=material.onBeforeCompile,successor=keep(new T.MeshStandardMaterial());
   successor.onBeforeCompile=function(shader,...args){return Reflect.apply(previous,this,[shader,...args]);};
   // Register only this new probe. Registering the coat here would conceal a
   // missing production registration of the coat's own additive wrapper.
   return registerSharedGeometryShader(successor,previous);
  };
  assert.equal(successorAllowed(fixture.far[0].material),true,'The actual dressed static deer coat must remain a known composition');
  assert.equal(successorAllowed(keep(createDeerCoat(T))),true,'No-texture mode must retain the native predecessor provenance');

  const owner={},otherOwner={};let knownPrevious,unknownPrevious;
  const dressed=registered=>keep(createDeerCoat(T,proxy=>{
   const material=proxy.material,previous=material.onBeforeCompile;
   material.onBeforeCompile=function retainedOwner(shader,...args){return Reflect.apply(previous,this,[shader,...args]);};
   material.customProgramCacheKey=()=> 'same-authored-key';
   if(registered){
    knownPrevious=material.onBeforeCompile;
    assert.equal(registerSharedGeometryShader(material,previous),true);
    registerAtmosphereProgram(material,owner,false,previous);
   }else unknownPrevious=material.onBeforeCompile;
  }));
  const known=dressed(true),unknown=dressed(false);
  assert.notEqual(knownPrevious,unknownPrevious);assert.equal(knownPrevious.toString(),unknownPrevious.toString());
  assert.equal(known.customProgramCacheKey(),unknown.customProgramCacheKey());
  assert.equal(successorAllowed(known),true);
  assert.equal(hasAtmosphereProgram(known.onBeforeCompile,owner),true);
  assert.equal(hasAtmosphereProgram(known.onBeforeCompile,otherOwner),false);
  assert.equal(successorAllowed(unknown),false,'Matching callback text and keys must not approve an unknown predecessor');
  assert.equal(hasAtmosphereProgram(unknown.onBeforeCompile,owner),false);
 });

 test('missing, duplicated or incompatible shader anchors fail closed',t=>{
  const plain=createDeerCoat(T);t.after(()=>plain.dispose());
  for(const [field,anchor] of [['vertexShader','#include <begin_vertex>'],['fragmentShader','#include <roughnessmap_fragment>'],['fragmentShader','#include <color_fragment>']]){
   for(const replacement of ['',anchor+'\n'+anchor]){
    const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};
    shader[field]=shader[field].replace(anchor,replacement);
    assert.throws(()=>plain.onBeforeCompile(shader,{}),/Deer surface shader anchor changed/);
   }
  }
  for(const declaration of ['skinFade=1.;','float skinFade=1.;float skinFade=.5;']){
   const coat=createDeerCoat(T,proxy=>{proxy.material.onBeforeCompile=shader=>{shader.fragmentShader+='\n'+declaration;};});
   t.after(()=>coat.dispose());assert.throws(()=>compile(coat),/Deer fur fade shader anchor changed/);
  }
 });

 test('actual photographic fur retains its bindings and microvariation without another sampler or animation uniform',t=>{
  const original=new T.MeshStandardMaterial({name:'White-tailed deer fur coat'}),geometry=new T.BufferGeometry();
  const reference=new T.Mesh(geometry,original);reference.name='White-tailed deer fur surface';
  applyRealisticMaterials(reference);
  t.after(()=>{geometry.dispose();original.dispose();if(reference.material!==original)reference.material.dispose();});
  const prior=compile(reference.material),coat=fixture.near[0].material,shader=compile(coat),fragment=shader.fragmentShader;
  assert.equal(coat.userData.realisticSurface,'fur');assert.equal(coat.userData.realisticProfile,'fur|triplanar');
  assert.equal(shader.uniforms.skinColor.value,prior.uniforms.skinColor.value);
  assert.equal(shader.uniforms.skinDetail.value,prior.uniforms.skinDetail.value);
  assert.equal(shader.uniforms.skinPlanar.value,false);
  assert.deepEqual(shader.uniforms.skinProfile.value.toArray(),[3,prior.uniforms.skinProfile.value.y,.003]);
  assert.deepEqual(Object.keys(shader.uniforms).sort(),Object.keys(prior.uniforms).sort());
  assert.equal((fragment.match(/\buniform\b/g)??[]).length,(prior.fragmentShader.match(/\buniform\b/g)??[]).length);
  assert.equal((fragment.match(/uniform\s+sampler2D\b/g)??[]).length,(prior.fragmentShader.match(/uniform\s+sampler2D\b/g)??[]).length);
  assert.equal((fragment.match(/\b(?:for|while)\s*\(/g)??[]).length,(prior.fragmentShader.match(/\b(?:for|while)\s*\(/g)??[]).length);
  assert(shader.vertexShader.includes('skinPosition=originalSurfacePosition;skinNormal=originalSurfaceNormal;'));
  assert(shader.vertexShader.includes('skinPosition=position;skinNormal=normal;'));
  assert(shader.vertexShader.includes('vDeerModelPosition=originalSurfacePosition;'));
  assert(shader.vertexShader.indexOf('vDeerModelPosition=position;')<shader.vertexShader.indexOf('#include <skinning_vertex>'));
  const fade=fragment.indexOf('float skinFade='),mask=fragment.indexOf('skinFade*=clamp(vDeerSurface.x,0.,1.);');
  assert(fade>=0&&mask>fade&&mask<fragment.indexOf('float skinGrain='));
  assert(mask<fragment.indexOf('vec2 skinGradient='));
  const baseRoughness=fragment.indexOf('roughnessFactor=clamp(vDeerSurface.y,.04,1.);');
  const detailRoughness=fragment.indexOf('roughnessFactor=clamp(roughnessFactor+(skinD.r-.5)*.16*skinFade,.08,1.);');
  assert(baseRoughness>=0&&detailRoughness>baseRoughness);
  assert(fragment.includes('normal=normalize(abs(skinDet)*normal-skinGrad);'));
  // Spots use bind-space coordinates and an authored surface role, not time or
  // screen position. The derivative fade suppresses unresolved distant dots.
  assert(fragment.includes('if(vDeerSurface.z>.5)'));
  assert(fragment.includes('deerUpper*deerFlank*deerTrunk'));
  assert(fragment.includes('max(diffuseColor.rgb,vec3(.78,.72,.60))'));
  assert(fragment.includes('1.-smoothstep(.20,.55,deerSpotFootprint)'));
  const again=compile(coat);
  assert.equal(again.vertexShader,shader.vertexShader);assert.equal(again.fragmentShader,fragment);
  assert.equal(coat.customProgramCacheKey(),reference.material.customProgramCacheKey()+'|belle-deer-surface-v2');
  t.mock.method(T.TextureLoader.prototype,'load',()=>assert.fail('A deer coat must reuse the prepared fur textures'));
  t.mock.method(T.TextureLoader.prototype,'loadAsync',()=>assert.fail('A deer coat must reuse the prepared fur textures'));
  const another=createDeerCoat(T,applyRealisticMaterials);t.after(()=>another.dispose());
  const equivalent=compile(another);
  assert.equal(equivalent.vertexShader,shader.vertexShader);assert.equal(equivalent.fragmentShader,fragment);
  assert.equal(another.customProgramCacheKey(),coat.customProgramCacheKey());
 });

 test('six deer retain their draw, skin, triangle and total-buffer budgets across the 48m LOD boundary',()=>{
  const {herd,near,far,resident,scene}=fixture;
  assert.deepEqual(herd.group.position.toArray(),[3078,0,13]);assert.equal(near.length,6);assert.equal(far.length,6);
  assert.deepEqual(near.map(deer=>deer.skeleton.bones[0].name),['Albino buck','Doe','Albino fawn','Doe','Doe','Spotted fawn']);
  assert.deepEqual(near.map(deer=>deer.scale.x),[1.05,.96,.57,.99,.92,.63]);
  assert.equal(near.reduce((n,deer)=>n+deer.skeleton.bones.length,0),66);
  assert.equal(new Set([...near,...far].map(deer=>deer.material)).size,1);
  for(const deer of near){assert.equal(deer.skeleton.bones.length,11);assert.equal(deer.geometry.groups.length,0);}
  assert(near.reduce((n,deer)=>n+triangles(deer.geometry),0)<=53708);
  assert(far.reduce((n,deer)=>n+triangles(deer.geometry),0)<=1512);
  // This includes the added per-vertex surface roles, not only positions.
  assert([...resident.geometries].reduce((n,geometry)=>n+bufferBytes(geometry),0)<=3836964);
  for(const [distance,draws,skinned] of [[0,14,6],[47.999,14,6],[48,8,0],[129.999,8,0]]){
   herd.pose(0,distance);const visible=[];herd.group.traverseVisible(object=>{if(object.isMesh)visible.push(object);});
   assert.equal(visible.length,draws);assert.equal(visible.filter(object=>object.isSkinnedMesh).length,skinned);
   assert.equal(visible.filter(object=>object.castShadow).length,7);
  }
  herd.pose(0,59.999);assert.equal(scene.userData.herdTargets.length,6);
  herd.pose(0,60);assert.equal(scene.userData.herdTargets,undefined);
 });

 test('merged deer attributes are finite, normalized and preserve hard-part and fawn surface roles',()=>{
  const {near,far}=fixture;
  for(const mesh of [...near,...far]){
   const geometry=mesh.geometry,count=geometry.attributes.position.count,surface=geometry.attributes.deerSurface;
   assert(count>0);assert.equal(surface.itemSize,3);assert.equal(surface.count,count);
   for(const attribute of Object.values(geometry.attributes)){
    assert.equal(attribute.count,count);
    for(const value of attribute.array)assert(Number.isFinite(value));
   }
   if(geometry.index)for(const index of geometry.index.array)assert(Number.isInteger(index)&&index>=0&&index<count);
   let spotted=0,fur=0,hard=0,eye=0;
   for(let i=0;i<count;i++){
    assert(surface.getX(i)>=0&&surface.getX(i)<=1);assert(surface.getY(i)>=.04&&surface.getY(i)<=1);
    assert(surface.getZ(i)===0||surface.getZ(i)===1);
    spotted+=surface.getZ(i);fur+=surface.getX(i)>0;hard+=surface.getX(i)===0;
    eye+=surface.getX(i)===0&&surface.getY(i)<.1;
   }
   assert(fur>0);assert(hard>0);
   if(mesh.isSkinnedMesh){
    assert(eye>0);
    const weights=geometry.attributes.skinWeight,ids=geometry.attributes.skinIndex;
    assert.equal(weights.itemSize,4);assert.equal(ids.itemSize,4);
    for(let i=0;i<count;i++){
     let total=0;
     for(let k=0;k<4;k++){
      const weight=weights.array[i*4+k],bone=ids.array[i*4+k];
      assert(weight>=0&&weight<=1);assert(Number.isInteger(bone)&&bone>=0&&bone<mesh.skeleton.bones.length);total+=weight;
     }
     assert(Math.abs(total-1)<1e-6);
    }
    assert.equal(spotted>0,mesh.skeleton.bones[0].name==='Spotted fawn');
   }else assert.equal(spotted,0);
  }
 });

 test('the baked body is connected and each mirrored limb is bound to its own existing joints',t=>{
  const body=makeDeerBody(T),second=makeDeerBody(T);t.after(()=>{body.dispose();second.dispose();});
  const position=body.attributes.position,ids=body.attributes.skinIndex,weights=body.attributes.skinWeight;
  // A shared decode cache must not let merging/transforms mutate later deer.
  for(const [name,attribute] of Object.entries(body.attributes))assert.notEqual(attribute.array.buffer,second.attributes[name].array.buffer);
  assert.notEqual(body.index.array.buffer,second.index.array.buffer);
  const unchanged=second.attributes.position.getX(0);position.setX(0,position.getX(0)+.001);
  assert.equal(second.attributes.position.getX(0),unchanged);position.setX(0,unchanged);
  const parents=Array.from({length:position.count},(_,i)=>i),edges=new Map();
  const find=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;};
  const join=(a,b)=>{parents[find(a)]=find(b);};
  for(let i=0;i<body.index.count;i+=3){
   const face=[body.index.getX(i),body.index.getX(i+1),body.index.getX(i+2)];assert.equal(new Set(face).size,3);
   for(let k=0;k<3;k++){
    const a=face[k],b=face[(k+1)%3];join(a,b);const key=a<b?a+':'+b:b+':'+a;edges.set(key,(edges.get(key)??0)+1);
   }
  }
  assert.equal(new Set(parents.map((_,i)=>find(i))).size,1);
  assert([...edges.values()].every(count=>count===2),'The smooth body must not acquire open seams');
  const bones=fixture.near[0].skeleton.bones,hips=bones[0].children.filter(bone=>bone!==bones[1]);
  assert.equal(hips.length,4);
  const boneHip=new Map();
  for(const hip of hips){
   assert.equal(hip.children.length,1);
   const mirror=hips.find(other=>other!==hip&&Math.abs(other.position.x-hip.position.x)<1e-9);
   assert(mirror);assert.equal(mirror.position.y,hip.position.y);assert.equal(mirror.position.z,-hip.position.z);
   assert.deepEqual(mirror.children[0].position.toArray(),hip.children[0].position.toArray());
   boneHip.set(bones.indexOf(hip),hip);boneHip.set(bones.indexOf(hip.children[0]),hip);
  }
  const strongest=new Map();
  for(let i=0;i<position.count;i++)for(let k=0;k<4;k++){
   const id=ids.array[i*4+k],weight=weights.array[i*4+k];if(weight===0)continue;
   strongest.set(id,Math.max(strongest.get(id)??0,weight));const hip=boneHip.get(id);
   if(hip){
    assert.equal(Math.sign(position.getX(i)),Math.sign(hip.position.x));
    assert.equal(Math.sign(position.getZ(i))||1,Math.sign(hip.position.z));
   }
  }
  assert.equal(strongest.size,11);for(const weight of strongest.values())assert(weight>.9);
 });

 test('sampled grazing and fleeing vertices remain finite and inside the retained culling sphere',()=>{
  const {herd,scene,near}=fixture,point=new T.Vector3(),world=new T.Vector3();
  scene.userData.chasingDog=null;
  for(let frame=0;frame<=1380;frame++){
   if(frame===1081)scene.userData.chasingDog={x:3078,z:9.1};
   herd.pose(frame/60,0);if(frame%60!==0)continue;scene.updateMatrixWorld(true);
   for(const deer of near){
    assert.deepEqual(deer.boundingSphere.center.toArray(),[0,.95,0]);assert.equal(deer.boundingSphere.radius,1.75);
    for(let i=0;i<deer.geometry.attributes.position.count;i++){
     deer.getVertexPosition(i,point);assert(point.toArray().every(Number.isFinite));
     assert(point.distanceTo(deer.boundingSphere.center)<=deer.boundingSphere.radius+1e-6);
     world.copy(point).applyMatrix4(deer.matrixWorld);assert(world.y>=-.015,'Flat-terrain pose penetrates the ground beyond the contact tolerance');
    }
   }
  }
 });

 test('fence, grass RNG output, collision volumes and preserve bounds match the original meadow exactly',()=>{
  const {herd,scene,colliders}=fixture;
  const fence=herd.group.getObjectByName('Nature Center preserve · closed gate');
  const grass=herd.group.children.find(object=>object.isMesh&&object.material.isMeshLambertMaterial);
  assert(fence&&grass);assert.equal(colliders.length,137);
  // Captured by constructing unmodified 0ef188353b52c080739012dc07c5c340f0c6743d
  // deerHerd.mjs (SHA256 c6c9a1b3b4f0907b321fa97903f823ee9daf16e2e18390485eaa6db5409dfa00)
  // with Three 0.185.1 and flat height=0. Hashes include attribute metadata,
  // every typed-array byte, indices, groups and draw ranges. Grass parity also
  // detects changes to the 104 legacy fawn RNG draws before grass generation.
  const expected={fence:'c7aa33fa7902cb4aa63f0eb33b128742b7a6a3041d1b842c2b6ff47f0bcda31e',grass:'024c4a5b259437e5b2bbce361d100f2d49da496bfb553e516c21697c9c7812b2',colliders:'df69c9c2005d839934ec7d233a78d5767da01e63fc8bebfcc0ab354c9619e8a2',preserve:'d15c07c9137e66d9941382c37a960f47987c11f5c106e2030ffa65b788dacda8'};
  const actual={fence:geometryReceipt(fence.geometry),grass:geometryReceipt(grass.geometry),colliders,preserve:scene.userData.preserveBounds};
  for(const [name,value] of Object.entries(actual))assert.equal(sha(JSON.stringify(value)),expected[name],name);
  assert.notEqual(fence.material,fixture.near[0].material,'The photographic deer coat must not redress the fence');
 });

 test('the nose, eye corners and cupped ears stay on the head through grazing',()=>{
  for(const animal of fixture.near){
   const {position,deerPatch,skinIndex,skinWeight}=animal.geometry.attributes;
   assert(deerPatch.normalized);assert.equal(deerPatch.itemSize,4);
   const eyes=[[],[]],ears=[[],[]],nose=[];
   for(let i=0;i<position.count;i++){
    const role=deerPatch.array[i*4+2],side=Number(position.getZ(i)>0);
    if(role===64||role===0)continue;
    assert.equal(skinIndex.getX(i),2);assert.equal(skinWeight.getX(i),1);
    assert.equal(deerPatch.getW(i),Number(animal.skeleton.bones[0].name.startsWith('Albino')));
    if(role===128)nose.push(i);
    if(role===192)eyes[side].push(i);
    if(role===255)ears[side].push(i);
   }
   for(const eye of eyes){
    assert(eye.length>0);
    // Inner corners must reach into the brow. A detached sideways bead
    // never crosses this section of the cheek.
    assert(eye.some(i=>Math.abs(position.getZ(i))<.058));
    assert(eye.some(i=>position.getX(i)>.617));
   }
   for(const ear of ears){
    assert(ear.some(i=>position.getY(i)<1.49));
    assert(ear.some(i=>position.getY(i)>1.60));
   }
   assert(nose.some(i=>position.getX(i)>.782&&position.getY(i)<1.32));
  }
 });

 test('concurrent habitats share one deer image and retain the prepared fur detail slot',async t=>{
  const atlas=new T.Texture(),requests=[];
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async url=>{requests.push(url);return atlas;});
  const frame=globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame=fn=>setImmediate(fn);
  t.after(()=>{if(frame)globalThis.requestAnimationFrame=frame;else delete globalThis.requestAnimationFrame;atlas.dispose();});
  const habitats=await Promise.all(['woods','nashua','shadownook','woodside',null].map(id=>prepareHerd({
   T,scene:new T.Scene(),terrain:{height:()=>0},mergeGeometries,
   clearing:id?{id,name:id,x:0,z:0,deer:[{x:0,z:0,yaw:0,scale:1}]}:undefined
  })));
  assert.equal(requests.length,1);assert.match(requests[0],/deerWhitetail\.webp$/);
  assert.equal(atlas.colorSpace,T.SRGBColorSpace);
  const fallback=compile(fixture.near[0].material);
  for(const {group} of habitats){
   t.after(()=>{for(const resources of Object.values(residentResources(group)))for(const item of resources)item.dispose();});
   const coat=group.children.find(o=>o.isSkinnedMesh).material;
   const shader=compile(coat);
   assert.equal(coat.deerSkin,atlas);assert.equal(shader.uniforms.skinColor.value,atlas);
   assert.equal(shader.uniforms.skinDetail.value,fallback.uniforms.skinDetail.value);
   assert.deepEqual(Object.keys(shader.uniforms).sort(),Object.keys(fallback.uniforms).sort());
   assert.notEqual(coat.customProgramCacheKey(),fixture.near[0].material.customProgramCacheKey());
   assert(shader.vertexShader.includes('vDeerPatch=deerPatch;'));
   assert(shader.fragmentShader.includes('vDeerModelPosition'));
  }
  assert.notEqual(compile(fixture.near[0].material).uniforms.skinColor.value,atlas);
 });

 test('construction releases merged source geometries and abandoned materials without disposing resident resources',()=>{
  for(const [kind,resources] of Object.entries(fixture.resources))for(const [resource,record] of resources){
   assert.equal(record.disposed,fixture.resident[kind].has(resource)?0:1,kind+' '+resource.type);
  }
 });
});
