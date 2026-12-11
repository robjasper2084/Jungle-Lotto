import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {WebGLTextures} from 'three/src/renderers/webgl/WebGLTextures.js';
import {WebGLProperties} from 'three/src/renderers/webgl/WebGLProperties.js';
import {animeRider} from './referenceActors.ts';
import {batchArmoredInk,shareRiderPalettes} from './riderInkBatch.ts';

test('live rider uploads current poses to independent textures and releases each once',()=>{
 const bone=new T.Bone(),control=new T.Skeleton([bone]);
 const pieces=[new T.SkinnedMesh(),new T.SkinnedMesh()];
 for(const mesh of pieces)mesh.bind(control.clone(),new T.Matrix4());
 const uploaded:T.Texture[]=[];
 const renderer={initTexture:(texture:T.Texture)=>{uploaded.push(texture);}};
 shareRiderPalettes(pieces,renderer);
 const skin=pieces[0].skeleton;
 assert.equal(pieces[1].skeleton,skin);
 assert.equal(skin.bones[0],bone);
 assert.equal(skin.boneInverses,control.boneInverses);
 assert.equal(uploaded.length,3);assert.equal(new Set(uploaded.map(t=>t.source)).size,3);
 shareRiderPalettes(pieces,renderer);
 assert.equal(uploaded.length,3);
 for(let frame=0;frame<8;frame++){
  bone.position.set(frame,frame*.25,-frame);bone.rotation.y=frame*.1;bone.updateMatrixWorld();
  control.update();skin.update();
  const texture=skin.boneTexture!;
  assert.equal(texture,uploaded[frame%3]);
  assert.equal(texture.image.data,skin.boneMatrices);
  assert.deepEqual(skin.boneMatrices!.subarray(0,16),control.boneMatrices);
 }
 const releases=uploaded.map(()=>0);
 uploaded.forEach((texture,i)=>texture.addEventListener('dispose',()=>{releases[i]++;}));
 skin.computeBoneTexture();
 assert.deepEqual(releases,[1,1,1]);assert(!uploaded.includes(skin.boneTexture!));
 const rebuilt=new Set<T.Texture>();
 for(let i=0;i<3;i++){bone.position.x+=1;bone.updateMatrixWorld();skin.update();rebuilt.add(skin.boneTexture!);}
 assert.equal(rebuilt.size,3);
 let count=0;for(const t of rebuilt)t.addEventListener('dispose',()=>{count++;});
 skin.dispose();skin.dispose();
 assert.equal(count,3);assert.equal(skin.boneTexture,null);
});

function palette(skeleton:T.Skeleton){const matrices=skeleton.boneMatrices;assert(matrices);return matrices;}

function paletteFixture(){
 const root=new T.Group(),hip=new T.Bone(),leg=new T.Bone();
 root.add(hip);hip.add(leg);leg.position.y=-.6;root.updateMatrixWorld(true);
 const control=new T.Skeleton([hip,leg]);control.computeBoneTexture();
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0,1],3));
 geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,1,0,0,1,0,0,0,0,1,0,0],4));
 geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([.625,.375,0,0,1,0,0,0,.25,.75,0,0],4));
 const mesh=new T.SkinnedMesh(geometry),native=new T.SkinnedMesh(geometry);
 mesh.bind(control.clone(),new T.Matrix4());native.bind(control,new T.Matrix4());
 const textures:T.Texture[]=[];
 shareRiderPalettes([mesh],{initTexture:t=>textures.push(t)});
 const skin=mesh.skeleton;
 const verify=()=>{
  control.update();skin.update();
  assert.deepEqual(new Uint8Array(palette(skin).buffer),new Uint8Array(palette(control).buffer));
  for(let i=0;i<3;i++)assert.deepEqual(mesh.getVertexPosition(i,new T.Vector3()).toArray(),native.getVertexPosition(i,new T.Vector3()).toArray());
 };
 return {root,hip,leg,skin,control,mesh,textures,verify};
}

// Exercise Three's actual texture/source ownership and version checks while
// recording GL submission arguments. This does not claim hardware timing.
function textureDriver(){
 let current:object|null=null,nextConstant=1000;
 const constants=new Map<string,number>(),uploads:{texture:object;data:Uint32Array}[]=[];
 const gl=new Proxy({createTexture:()=>({}),deleteTexture:()=>{},texParameteri:()=>{}},{get(target,key){
  if(key in target)return target[key as keyof typeof target];
  if(typeof key==='string'&&key===key.toUpperCase()){
   if(!constants.has(key))constants.set(key,nextConstant++);
   return constants.get(key);
  }
  throw Error('Unexpected GL operation '+String(key));
 }});
 const state={bindTexture:(_target:number,texture:object)=>{current=texture;},activeTexture:()=>{},pixelStorei:()=>{},texStorage2D:()=>{},
  texSubImage2D:(...args:unknown[])=>{const data=args[8] as Float32Array;assert(current);uploads.push({texture:current,data:new Uint32Array(data.buffer,data.byteOffset,data.length).slice()});}};
 type DriverArgs=ConstructorParameters<typeof WebGLTextures>;
 const driver=new WebGLTextures(gl as unknown as DriverArgs[0],{has:()=>false,get:()=>null} as unknown as DriverArgs[1],
  state as unknown as DriverArgs[2],new WebGLProperties(),{maxTextureSize:4096} as DriverArgs[4],
  {convert:(value:number)=>value===T.RGBAFormat?Reflect.get(gl,'RGBA'):value===T.FloatType?Reflect.get(gl,'FLOAT'):value} as DriverArgs[5],
  {memory:{textures:0}} as DriverArgs[6]);
 return {uploads,submit:(texture:T.Texture)=>driver.setTexture2D(texture,0)};
}

test('unchanged shadow and color visits keep one exact palette without repeated texture submissions',()=>{
 const f=paletteFixture(),driver=textureDriver();
 f.textures.forEach(driver.submit);f.verify();driver.submit(f.skin.boneTexture!);
 const versions=f.textures.map(t=>t.version),sources=f.textures.map(t=>t.source.version),texture=f.skin.boneTexture;
 const before=driver.uploads.length;
 for(let pass=0;pass<12;pass++){f.verify();driver.submit(f.skin.boneTexture!);}
 assert.equal(f.skin.boneTexture,texture);
 assert.deepEqual(f.textures.map(t=>t.version),versions);
 assert.deepEqual(f.textures.map(t=>t.source.version),sources);
 assert.equal(driver.uploads.length,before);
 f.hip.rotation.x=.2;f.root.updateMatrixWorld(true);f.verify();driver.submit(f.skin.boneTexture!);
 assert.equal(driver.uploads.length,before+1);
 assert.deepEqual(driver.uploads.at(-1)!.data,new Uint32Array(palette(f.control).buffer));
});

test('changed world transforms, inverse binds, bone order and bone replacements retain native palette and vertex bytes',()=>{
 const f=paletteFixture();f.verify();
 const change=(mutate:()=>void)=>{
  const before=f.textures.reduce((n,t)=>n+t.version,0);
  mutate();f.verify();
  assert.equal(f.textures.reduce((n,t)=>n+t.version,0),before+1);
  f.verify();assert.equal(f.textures.reduce((n,t)=>n+t.version,0),before+1);
 };
 change(()=>{f.root.position.set(600,8,1070);f.hip.rotation.set(.2,.3,-.4);f.leg.scale.set(1,.9,1.1);f.root.updateMatrixWorld(true);});
 change(()=>{f.skin.boneInverses[0].elements[12]+=.125;});
 change(()=>{f.skin.bones.reverse();f.control.bones.reverse();});
 change(()=>{const replacement=new T.Bone();replacement.position.set(3,4,5);replacement.updateMatrixWorld();f.skin.bones[0]=replacement;f.control.bones[0]=replacement;});
});

test('exact float bytes include palette padding and preserve native recomputation after external CPU edits',()=>{
 const f=paletteFixture();f.verify();
 const total=()=>f.textures.reduce((n,t)=>n+t.version,0),before=total();
 palette(f.skin)[0]=123;f.verify();assert.equal(total(),before);
 // Padding is uploaded too; signed zero must not be mistaken for equal bytes.
 const padding=f.skin.bones.length*16;
 palette(f.skin)[padding]=-0;palette(f.control)[padding]=-0;
 f.verify();assert.equal(total(),before+1);
 palette(f.skin)[padding]=0;palette(f.control)[padding]=0;
 f.verify();assert.equal(total(),before+2);
 const skinWords=new Uint32Array(palette(f.skin).buffer),nativeWords=new Uint32Array(palette(f.control).buffer);
 skinWords[padding]=0x7fc01234;nativeWords[padding]=0x7fc01234;
 f.verify();assert.equal(total(),before+3);f.verify();assert.equal(total(),before+3);
 skinWords[padding]=0x7fc05678;nativeWords[padding]=0x7fc05678;
 f.verify();assert.equal(total(),before+4);
});

test('an older ring slot and replaced texture source or image cannot reuse a stale GPU pose',()=>{
 const f=paletteFixture(),driver=textureDriver();f.textures.forEach(driver.submit);
 for(let pose=0;pose<3;pose++){f.hip.position.x=pose;f.root.updateMatrixWorld(true);f.verify();driver.submit(f.skin.boneTexture!);}
 const before=driver.uploads.length;
 f.skin.boneTexture=f.textures[0] as T.DataTexture;
 f.verify();driver.submit(f.skin.boneTexture!);assert.equal(driver.uploads.length,before+1);
 assert.deepEqual(driver.uploads.at(-1)!.data,new Uint32Array(palette(f.control).buffer));
 const texture=f.skin.boneTexture!;
 texture.source=new T.Source(texture.image);
 const versions=f.textures.reduce((n,t)=>n+t.version,0);
 f.verify();assert.equal(f.textures.reduce((n,t)=>n+t.version,0),versions+1);
 const image=f.skin.boneTexture!.image;
 f.skin.boneTexture!.image={data:image.data,width:image.width,height:image.height};
 f.verify();assert.equal(f.textures.reduce((n,t)=>n+t.version,0),versions+2);
 f.skin.boneTexture!.image.data=new Float32Array(palette(f.skin));
 f.verify();assert.equal(f.textures.reduce((n,t)=>n+t.version,0),versions+3);
 f.skin.boneTexture!.needsUpdate=true;
 f.verify();assert.equal(f.textures.reduce((n,t)=>n+t.version,0),versions+5);
 f.skin.boneTexture!.source.needsUpdate=true;
 f.verify();assert.equal(f.textures.reduce((n,t)=>n+t.version,0),versions+6);
});

test('fresh renderer ownership and disposed texture allocation still upload an unchanged pose',()=>{
 const f=paletteFixture(),first=textureDriver();f.verify();
 const texture=f.skin.boneTexture!,version=texture.version;
 first.submit(texture);first.submit(texture);assert.equal(first.uploads.length,1);
 // Restored contexts use fresh WebGLTextures ownership, as do other renderers.
 const restored=textureDriver();f.verify();assert.equal(texture.version,version);
 restored.submit(texture);assert.equal(restored.uploads.length,1);
 texture.dispose();f.verify();assert.equal(texture.version,version);
 restored.submit(texture);assert.equal(restored.uploads.length,2);
 assert.deepEqual(restored.uploads.at(-1)!.data,new Uint32Array(palette(f.control).buffer));
 f.skin.computeBoneTexture();f.verify();assert.notEqual(f.skin.boneTexture,texture);
 restored.submit(f.skin.boneTexture!);assert.equal(restored.uploads.length,3);
});

test('native palette failure restores the bound texture and does not rotate or dirty an incomplete pose',()=>{
 const f=paletteFixture();f.verify();
 const texture=f.skin.boneTexture,versions=f.textures.map(t=>t.version),inverse=f.skin.boneInverses[1];
 f.hip.position.x=2;f.root.updateMatrixWorld(true);
 f.skin.boneInverses[1]=undefined as unknown as T.Matrix4;
 assert.throws(()=>f.skin.update());
 assert.equal(f.skin.boneTexture,texture);assert.deepEqual(f.textures.map(t=>t.version),versions);
 f.skin.boneInverses[1]=inverse;f.verify();
 assert.equal(f.textures.reduce((n,t)=>n+t.version,0),versions.reduce((a,b)=>a+b,0)+1);
 f.skin.dispose();f.hip.position.x=4;f.root.updateMatrixWorld(true);f.verify();
 assert.equal(f.skin.boneTexture,null);
 f.skin.computeBoneTexture();f.verify();assert(f.skin.boneTexture);
});

test('armored ink keeps source layers, picking meshes and unshared bone poses',()=>{
 const scene=new T.Scene(),root=new T.Group(),armor=new T.Group(),bone=new T.Bone();
 scene.add(root);root.add(bone,armor);armor.name='Armored_Rider_Surface';
 const base=new T.Skeleton([bone]),otherBone=new T.Bone();
 const shape=new T.BoxGeometry();
 const count=shape.getAttribute('position').count;
 shape.setAttribute('skinIndex',new T.Uint16BufferAttribute(new Uint16Array(count*4),4));
 shape.setAttribute('skinWeight',new T.Float32BufferAttribute(Array.from({length:count*4},(_,i)=>i%4===0?1:0),4));
 const pieces=[0,1].map(()=>{
  const mesh=new T.SkinnedMesh(shape,new T.MeshStandardMaterial());armor.add(mesh);
  mesh.bind(base.clone(),new T.Matrix4());return mesh;
 });
 const independent=new T.SkinnedMesh(shape,new T.MeshStandardMaterial());
 root.add(independent);independent.bind(new T.Skeleton([otherBone]),new T.Matrix4());
 animeRider(root);assert.equal(pieces[0].skeleton,pieces[1].skeleton);assert.notEqual(pieces[0].skeleton,independent.skeleton);
 const outline=pieces[0].children[0] as T.SkinnedMesh,old=outline.material;
 batchArmoredInk(root,root);
 const batch=armor.getObjectByName('Anime ink · armored rider') as T.SkinnedMesh;
 const camera=new T.PerspectiveCamera(),update=()=>batch.onBeforeRender({} as T.WebGLRenderer,scene,camera,batch.geometry,batch.material as T.Material,null as unknown as T.Group);
 assert.equal(outline.parent,pieces[0]);assert.equal((outline.material as T.Material).side,T.BackSide);
 outline.layers.set(2);update();assert.equal(batch.geometry.drawRange.count,shape.index!.count);
 pieces[1].visible=false;update();assert.equal(batch.geometry.drawRange.count,0);
 outline.layers.set(0);pieces[1].visible=true;update();assert.equal(batch.geometry.drawRange.count,shape.index!.count*2);
 scene.remove(root);assert.equal(batch.parent,null);assert.equal(outline.material,old);
});
