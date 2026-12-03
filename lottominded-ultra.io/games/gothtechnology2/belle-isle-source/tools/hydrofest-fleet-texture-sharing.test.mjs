import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as T from '../game/node_modules/three/build/three.module.js';
import {GLTFLoader} from '../game/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import {unzipSync} from '../game/node_modules/fflate/esm/index.mjs';
import {shareHydroFleetTextures} from '../game/src/belle/hydrofestFleetTextureSharing.mjs';
import {HYDRO_ASSET_BUNDLE,HYDRO_ASSET_SOURCES} from '../game/src/belle/hydrofestAssetBundlePolicy.mjs';
import {validateReviewArchive} from '../game/src/belle/hydrofestReviewPack.mjs';

const red=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64');
const blue=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC','base64');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function fixture(png=red){
 const json={asset:{version:'2.0'},buffers:[{byteLength:png.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:png.length}],images:[{bufferView:0,mimeType:'image/png'}],textures:[{source:0}]};
 const raw=Buffer.from(JSON.stringify(json)),jsonBytes=Buffer.alloc(Math.ceil(raw.length/4)*4,32),bin=Buffer.alloc(Math.ceil(png.length/4)*4);raw.copy(jsonBytes);png.copy(bin);
 const bytes=Buffer.alloc(28+jsonBytes.length+bin.length);bytes.writeUInt32LE(0x46546c67,0);bytes.writeUInt32LE(2,4);bytes.writeUInt32LE(bytes.length,8);bytes.writeUInt32LE(jsonBytes.length,12);bytes.writeUInt32LE(0x4e4f534a,16);jsonBytes.copy(bytes,20);bytes.writeUInt32LE(bin.length,20+jsonBytes.length);bytes.writeUInt32LE(0x004e4942,24+jsonBytes.length);bin.copy(bytes,28+jsonBytes.length);
 let closed=0;const bitmap={width:1,height:1,pixelHash:sha(png),close(){closed++;}},texture=new T.Texture(bitmap);texture.flipY=false;texture.colorSpace=T.SRGBColorSpace;texture.needsUpdate=true;
 const material=new T.MeshStandardMaterial({map:texture}),geometry=new T.BoxGeometry(),mesh=new T.Mesh(geometry,material),scene=new T.Group();scene.add(mesh);
 return {gltf:{scene,scenes:[scene],parser:{json,extensions:{KHR_binary_glTF:{body:bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength)}},associations:new Map([[texture,{textures:0}]]),textureLoader:{isImageBitmapLoader:true,options:{premultiplyAlpha:'none',colorSpaceConversion:'none'}}}},bytes,texture,material,geometry,bitmap,closed:()=>closed};
}
function textureState(texture){
 const properties=Object.getOwnPropertyDescriptors(texture);delete properties.source;
 return {properties,uv:[texture.offset.toArray(),texture.repeat.toArray(),texture.center.toArray(),texture.matrix.toArray()]};
}
function allTextures(gltf){const set=new Set();gltf.scene.traverse(node=>{for(const material of node.material?(Array.isArray(node.material)?node.material:[node.material]):[])for(const value of Object.values(material))if(value?.isTexture)set.add(value);});return [...set];}

test('identical embedded PNGs share only Source, preserving textures, bindings and geometry',async()=>{
 const a=fixture(),b=fixture(),before=[a,b].map(f=>textureState(f.texture)),positions=[a,b].map(f=>f.geometry.attributes.position.array.slice()),originalBytes=[a.bytes.slice(),b.bytes.slice()];
 const result=await shareHydroFleetTextures([a.gltf,b.gltf],[a.bytes,b.bytes]);
 assert.equal(result.sourcesBefore,2);assert.equal(result.sourcesAfter,1);assert.equal(result.sharedSources,1);assert.equal(result.sharedTextures,1);
 assert.notEqual(a.texture,b.texture);assert.equal(a.texture.source,b.texture.source);assert.equal(a.texture.image.pixelHash,b.bitmap.pixelHash);
 for(const [i,f] of [a,b].entries()){assert.deepEqual(textureState(f.texture),before[i]);assert.equal(f.material.map,f.texture);assert.equal(f.gltf.scene.children[0].geometry,f.geometry);assert.deepEqual(f.geometry.attributes.position.array,positions[i]);assert.deepEqual(f.bytes,originalBytes[i]);}
});

test('a different pixel image is never interned, even with identical dimensions and texture state',async()=>{
 const a=fixture(red),b=fixture(blue),sources=[a.texture.source,b.texture.source];
 const result=await shareHydroFleetTextures([a.gltf,b.gltf],[a.bytes,b.bytes]);
 assert.equal(result.uniqueImages,2);assert.equal(result.sharedSources,0);assert.equal(a.texture.source,sources[0]);assert.equal(b.texture.source,sources[1]);assert.notEqual(a.texture.image.pixelHash,b.texture.image.pixelHash);
});

test('sampler, color space, upload state and UV changes each prevent sharing',async()=>{
 const changes=[t=>t.colorSpace=T.NoColorSpace,t=>t.wrapS=T.RepeatWrapping,t=>t.wrapT=T.RepeatWrapping,t=>t.minFilter=T.LinearFilter,t=>t.magFilter=T.NearestFilter,t=>t.anisotropy=4,t=>t.flipY=true,t=>t.premultiplyAlpha=true,t=>t.generateMipmaps=false,t=>t.channel=1,t=>t.offset.x=.25,t=>t.repeat.y=2,t=>t.center.x=.5,t=>t.rotation=.2,t=>t.matrixAutoUpdate=false,t=>t.matrix.elements[0]=2,t=>t.source.dataReady=false];
 for(const change of changes){const a=fixture(),b=fixture();change(b.texture);const sources=[a.texture.source,b.texture.source];const result=await shareHydroFleetTextures([a.gltf,b.gltf],[a.bytes,b.bytes]);assert.equal(result.sharedSources,0);assert.equal(a.texture.source,sources[0]);assert.equal(b.texture.source,sources[1]);}
});

test('malformed source bytes, wrong associations and size mismatches fail atomically',async()=>{
 const cases=[f=>f.bytes.writeUInt32LE(12,8),f=>f.gltf.parser.json.images[0].bufferView=99,f=>f.bitmap.width=2,f=>f.bytes.set(fixture(blue).bytes)];
 for(const corrupt of cases){const a=fixture(),b=fixture(),bad=fixture(),sources=[a.texture.source,b.texture.source,bad.texture.source];corrupt(bad);await assert.rejects(shareHydroFleetTextures([a.gltf,b.gltf,bad.gltf],[a.bytes,b.bytes,bad.bytes]),/Hydro fleet texture sharing/);assert.deepEqual([a.texture.source,b.texture.source,bad.texture.source],sources);}
});

test('sharing is idempotent and does not close bitmaps or dispose another Texture owner',async()=>{
 const a=fixture(),b=fixture();let aDisposals=0,bDisposals=0;a.texture.addEventListener('dispose',()=>aDisposals++);b.texture.addEventListener('dispose',()=>bDisposals++);
 await shareHydroFleetTextures([a.gltf,b.gltf],[a.bytes,b.bytes]);
 const again=await shareHydroFleetTextures([a.gltf,b.gltf],[a.bytes,b.bytes]);assert.equal(again.sharedTextures,0);assert.equal(again.sourcesBefore,1);assert.equal(again.sourcesAfter,1);assert.equal(again.imageBitmapsClosed,0);assert.equal(a.closed()+b.closed(),0);assert.equal(aDisposals+bDisposals,0);
 b.texture.dispose();assert.equal(aDisposals,0);assert.equal(bDisposals,1);assert.equal(a.material.map,a.texture);assert.equal(a.texture.image.width,1);assert.equal(a.closed()+b.closed(),0);
});

test('the exact three reviewed fleet LODs keep every Texture but reduce eight Sources to three',async()=>{
 const packed=Buffer.concat(await Promise.all(HYDRO_ASSET_BUNDLE.parts.map(part=>readFile(new URL('../game/'+part.path.slice(2),import.meta.url)))));
 const bundle=unzipSync(new Uint8Array(packed),{filter:entry=>entry.name===HYDRO_ASSET_SOURCES['./dev-assets/hydrofest/review-fleet.zip'].entry});
 const models=await validateReviewArchive(unzipSync(bundle['dev-assets/hydrofest/review-fleet.zip'])),bytes=['LOD0','LOD1','LOD2'].map(tier=>models[tier]),originalHashes=bytes.map(sha);
 const oldSelf=globalThis.self,oldBitmap=globalThis.createImageBitmap,oldProgress=globalThis.ProgressEvent;let decoded=0,closed=0;
 globalThis.self=globalThis;globalThis.ProgressEvent=class extends Event{constructor(type,options={}){super(type);Object.assign(this,options);}};
 // Exercise real GLTFLoader/Texture/Source ownership. This is not a browser
 // decoder or GPU test; immutable bitmap dimensions and byte hashes are mocked.
 globalThis.createImageBitmap=async blob=>{const image=Buffer.from(await blob.arrayBuffer());decoded++;return {width:image.readUInt32BE(16),height:image.readUInt32BE(20),pixelHash:sha(image),close(){closed++;}};};
 try{
  const loader=new GLTFLoader(),gltfs=[];for(const data of bytes)gltfs.push(await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),''));
  const textures=gltfs.flatMap(allTextures),before=textures.map(texture=>({state:textureState(texture),hash:texture.image.pixelHash})),bindings=[];for(const gltf of gltfs)gltf.scene.traverse(node=>{if(node.isMesh)bindings.push([node,node.material,node.geometry,node.geometry.attributes.position.array.slice()]);});
  assert.equal(textures.length,8);assert.equal(decoded,8);
  const result=await shareHydroFleetTextures(gltfs,bytes);
  assert.deepEqual(result,{textures:8,eligibleTextures:8,uniqueImages:3,sourcesBefore:8,sourcesAfter:3,sharedSources:5,sharedTextures:5,imageBitmapsClosed:0});
  assert.deepEqual(gltfs.flatMap(allTextures),textures);assert.equal(new Set(textures.map(texture=>texture.source)).size,3);assert.equal(closed,0);assert.deepEqual(bytes.map(sha),originalHashes);
  textures.forEach((texture,i)=>{assert.deepEqual(textureState(texture),before[i].state);assert.equal(texture.image.pixelHash,before[i].hash);});
  for(const [node,material,geometry,position] of bindings){assert.equal(node.material,material);assert.equal(node.geometry,geometry);assert.deepEqual(geometry.attributes.position.array,position);}
  const cloneTextures=gltfs.flatMap(gltf=>allTextures({scene:gltf.scene.clone(true)}));assert.deepEqual(new Set(cloneTextures),new Set(textures));assert.equal(new Set(cloneTextures.map(texture=>texture.source)).size,3);
 }finally{globalThis.self=oldSelf;globalThis.createImageBitmap=oldBitmap;globalThis.ProgressEvent=oldProgress;}
});
