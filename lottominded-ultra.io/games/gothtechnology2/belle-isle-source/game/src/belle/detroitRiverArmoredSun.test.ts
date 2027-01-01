import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {skipEmptyColourDraws} from './emptyColourDraws.ts';
import {cinematicRider} from './referenceActors.ts';
import {applyRealisticMaterials} from './realisticMaterials.ts';

function pass(){
 const scene=new T.Scene(),sun=new T.DirectionalLight(),target=new T.WebGLRenderTarget(8,8);
 scene.add(sun);sun.castShadow=true;sun.shadow.map=target;
 const seen:(T.BufferAttribute|null)[]=[];
 const state={target:target as T.WebGLRenderTarget|null,fail:false};
 const owner={
  properties:{get:()=>({})},xr:{isPresenting:false},shadowMap:{type:T.PCFShadowMap},
  getRenderTarget:()=>state.target,
  renderBufferDirect(_camera:T.Camera,_world:T.Scene,g:T.BufferGeometry){
   seen.push(g.index);if(state.fail)throw Error('shadow rejected');
  }
 } as unknown as T.WebGLRenderer;
 const restore=skipEmptyColourDraws(owner,scene,()=>true,()=>true)!;
 function draw(mesh:T.SkinnedMesh,depth=mesh.customDepthMaterial!,camera:T.Camera=sun.shadow.camera,world:T.Scene=null!,group:T.GeometryGroup=null!){
  const g=mesh.geometry,old=g.index,range={...g.drawRange},before=seen.length;
  try{owner.renderBufferDirect(camera,world,g,depth,mesh,group);}
  finally{assert.equal(g.index,old);assert.deepEqual(g.drawRange,range);}
  assert.equal(seen.length,before+1);
  return seen[before]!;
 }
 return {scene,sun,owner,draw,seen,state,dispose(){restore();target.dispose();}};
}

test('desktop PCF reuses only bit-identical active armor depth inputs across the shipped rig and animations',async t=>{
 const bytes=readFileSync(new URL('../../public/exports/rigged-heroes/DS_Armored_Rider_01.glb',import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'b213894836ccc70eae371ffef6fb6a41688537f08c59aed6ea93dfd96f491674');
 const textures:T.Texture[]=[],loader=new GLTFLoader();
 loader.register(()=>({name:'CPU_ARMOR_SUN',loadTexture:async()=>{const texture=new T.Texture();textures.push(texture);return texture;}}));
 const asset=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 const view=pass(),rider=asset.scene;
 t.after(()=>{view.dispose();textures.forEach(texture=>texture.dispose());});
 view.scene.add(rider);
 rider.traverse(m=>{if(m instanceof T.Mesh){m.castShadow=true;m.receiveShadow=true;}});
 applyRealisticMaterials(rider,'actor');cinematicRider(rider,undefined,true);
 const pairs=new Map<T.SkinnedMesh,Map<number,number>>();
 let bytesUsed=0,originals=0,unique=0,triangles=0,opaque=0,excluded=0;
 rider.getObjectByName('Armored_Rider_Surface')!.traverse(mesh=>{
  if(!(mesh instanceof T.SkinnedMesh))return;
  const geometry=mesh.geometry,index=geometry.index!,order=view.draw(mesh);
  assert.equal(view.draw(mesh,mesh.material,new T.PerspectiveCamera(),view.scene),index);
  if(mesh.material.transparent){assert.equal(order,index);excluded++;return;}
  assert.notEqual(order,index);assert.equal(order,view.draw(mesh));
  assert.equal(order.count,index.count);assert.equal(order.array.constructor,index.array.constructor);
  const mapped=new Map<number,number>();pairs.set(mesh,mapped);
  for(const key of ['position','skinIndex','skinWeight']){
   const attr=geometry.attributes[key] as T.BufferAttribute,arr=attr.array,width=arr.BYTES_PER_ELEMENT*attr.itemSize;
   const data=new Uint8Array(arr.buffer,arr.byteOffset,arr.byteLength);
   for(let j=0;j<index.count;j++){
    const a=index.array[j],b=order.array[j];
    if(a===b)continue;
    mapped.set(a,b);
    for(let i=0;i<width;i++)assert.equal(data[a*width+i],data[b*width+i]);
   }
  }
  bytesUsed+=order.array.byteLength;originals+=new Set(index.array).size;unique+=new Set(order.array).size;
  triangles+=order.count/3;opaque++;
 });
 assert.deepEqual({originals,unique,bytesUsed,triangles,opaque,excluded},
  {originals:48655,unique:23460,bytesUsed:279408,triangles:46568,opaque:7,excluded:1});
 const mixer=new T.AnimationMixer(rider),a=new T.Vector3(),b=new T.Vector3();
 assert.equal(asset.animations.length,5);
 for(const clip of asset.animations){
  mixer.stopAllAction();mixer.clipAction(clip).reset().play();mixer.setTime(clip.duration*.43);
  view.scene.updateMatrixWorld(true);
  for(const [mesh,remap] of pairs)for(const [i,j]of remap){
   mesh.getVertexPosition(i,a);mesh.getVertexPosition(j,b);assert(a.equals(b));
  }
 }
});

function fixture(desktop=true,custom=false){
 const body=new T.Group();body.name='Armored_Rider_Surface';
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(new Float32Array([
  0,0,0,1,0,0,0,1,0,0,0,0,-0,0,0,0,0,0,0,0,0]),3));
 const joints=new Uint8Array(28);joints[23]=3;
 g.setAttribute('skinIndex',new T.BufferAttribute(joints,4));
 const weights=new Float32Array(28);for(let i=0;i<28;i+=4)weights[i]=1;weights[27]=-0;
 g.setAttribute('skinWeight',new T.BufferAttribute(weights,4));
 g.setIndex(new T.BufferAttribute(new Uint16Array([0,1,2,3,1,2,4,5,6]),1));
 const material=new T.MeshStandardMaterial(),mesh=new T.SkinnedMesh(g,material);
 mesh.castShadow=true;body.add(mesh);
 if(custom)mesh.customDepthMaterial=new T.MeshDepthMaterial();
 cinematicRider(body,undefined,desktop);
 const depth=mesh.customDepthMaterial as T.MeshDepthMaterial;
 return {mesh,g,material,depth};
}

test('depth reuse preserves signed zero, inactive weights and every joint, including on exceptions',()=>{
 const view=pass(),{mesh,g}=fixture();
 const original=g.index!,order=view.draw(mesh);
 assert.deepEqual([...order.array],[0,1,2,0,1,2,4,5,6]);
 g.setDrawRange(3,3);assert.equal(view.draw(mesh),order);
 view.state.fail=true;assert.throws(()=>view.draw(mesh),/shadow rejected/);
 assert.equal(g.index,original);assert.deepEqual([...original.array],[0,1,2,3,1,2,4,5,6]);
 view.dispose();
});

test('unapproved skin, shader, geometry, mutated attribute and disposed resource retain the authored index',()=>{
 const view=pass();
 for(const entry of [fixture(false),fixture(true,true)])assert.equal(view.draw(entry.mesh),entry.g.index);
 const changes:Record<string,(item:ReturnType<typeof fixture>)=>void>={
  replacedDepth:({mesh})=>{mesh.customDepthMaterial=new T.MeshDepthMaterial();},
  sameCacheKey:({depth})=>{depth.onBeforeCompile=()=>{};},
  changedKey:({depth})=>{const key=depth.customProgramCacheKey();depth.customProgramCacheKey=()=>key;},
  changedType:({depth})=>Object.assign(depth,{type:'MeshNormalMaterial'}),
  changedRender:({depth})=>{depth.onBeforeRender=()=>{};},
  changedDepthVersion:({depth})=>{depth.needsUpdate=true;},
  shaderDefines:({depth})=>Object.assign(depth,{defines:{INJECT:true}}),
  changedHook:({mesh})=>{mesh.onBeforeShadow=()=>{};},
  newMaterial:({mesh})=>{mesh.material=new T.MeshStandardMaterial();},
  map:({material})=>{material.map=new T.Texture();},
  alpha:({depth})=>{depth.alphaTest=.1;},
  alphaCoverage:({material})=>{material.alphaToCoverage=true;},
  displacement:({depth})=>{depth.displacementMap=new T.Texture();},
  clip:({depth})=>{depth.clippingPlanes=[new T.Plane()];},
  wire:({depth})=>{depth.wireframe=true;},
  indexVersion:({g})=>{g.index!.needsUpdate=true;},
  indexReplaced:({g})=>{g.index=g.index!.clone();},
  position:({g})=>{g.attributes.position.needsUpdate=true;},
  integerMode:({g})=>{(g.attributes.skinIndex as T.BufferAttribute).gpuType=T.IntType;},
  joint:({g})=>{g.attributes.skinIndex.needsUpdate=true;},
  weight:({g})=>{g.attributes.skinWeight.needsUpdate=true;},
  newArray:({g})=>{(g.attributes.skinWeight as T.BufferAttribute).array=new Float32Array(28);},
  normalized:({g})=>{g.attributes.skinWeight.normalized=true;},
  morph:({g})=>{g.morphAttributes.position=[g.attributes.position];},
  group:({g})=>g.addGroup(0,3,0),
  disposed:({g})=>g.dispose(),
  disposedDepth:({depth})=>depth.dispose(),
  disposedMaterial:({material})=>material.dispose(),
 };
 for(const [reason,change]of Object.entries(changes)){
  const f=fixture();assert.notEqual(view.draw(f.mesh),f.g.index);change(f);
  assert.equal(view.draw(f.mesh,f.depth),f.g.index,reason);
 }
 view.dispose();
});

test('original index stays active in color, reflections, other lights, non-PCF and unapproved targets',()=>{
 const v=pass(),{mesh,g,material,depth}=fixture(),index=g.index;
 assert.notEqual(v.draw(mesh),index);
 assert.equal(v.draw(mesh,material,v.sun.shadow.camera,v.scene),index);
 assert.equal(v.draw(mesh,depth,new T.OrthographicCamera()),index);
 assert.equal(v.draw(mesh,depth,v.sun.shadow.camera,null!,{start:0,count:3,materialIndex:0}),index);
 v.owner.shadowMap.type=T.VSMShadowMap;assert.equal(v.draw(mesh),index);v.owner.shadowMap.type=T.PCFShadowMap;
 v.owner.xr.isPresenting=true;assert.equal(v.draw(mesh),index);v.owner.xr.isPresenting=false;
 v.scene.overrideMaterial=new T.MeshDepthMaterial();assert.equal(v.draw(mesh),index);v.scene.overrideMaterial=null;
 v.state.target=null;assert.equal(v.draw(mesh),index);v.dispose();
});
