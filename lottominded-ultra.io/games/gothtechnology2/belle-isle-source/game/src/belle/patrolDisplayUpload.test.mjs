import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {patrolCabin} from './patrolCabin.mjs';

const tablet={userAgent:'Mozilla/5.0 (Macintosh)',platform:'MacIntel',maxTouchPoints:5};
const mobile={userAgent:'Mozilla/5.0 (iPad)',platform:'iPad',maxTouchPoints:5};
const driving={speed:10,steering:.2,s:12,pose:{x:444,z:820,road:'MacArthur Bridge'}};

// Exercise the actual cabin, texture and update logic. Substitute only the
// geometry builder and DOM. Browser pixel equivalence is checked separately.
function fixture(nav,{player=false,failAt=Infinity}={}){
 const contexts=[],reads=[],paint=[],images=[];
 const ctx={
  getImageData(...args){
   reads.push(args);
   if(reads.length===failAt)throw new Error('Canvas readback unavailable');
   const image={width:512,height:256,data:new Uint8ClampedArray(512*256*4)};
   image.data[0]=reads.length;
   images.push(image);
   return image;
  }
 };
 for(const method of ['fillRect','fillText','beginPath','closePath','lineTo','moveTo','arc','fill','stroke']){
  ctx[method]=(...args)=>paint.push([method,...args]);
 }
 const canvas={getContext(...args){contexts.push(args);return ctx;}};
 const document={createElement(tag){assert.equal(tag,'canvas');return canvas;}};
 const batch=()=>({box(){},rail(){},grid(){},route(){},finish:()=>new T.BufferGeometry()});
 const saved=['document','navigator'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
 try{
  Object.defineProperty(globalThis,'document',{value:document,configurable:true});
  Object.defineProperty(globalThis,'navigator',{value:nav,configurable:true});
  const cabin=patrolCabin(batch(),batch(),1.1,1.6,player?batch:null);
  const map=cabin.mesh.material.map;
  assert.deepEqual(contexts,[['2d']]);
  assert.deepEqual([canvas.width,canvas.height],[512,256]);
  assert.ok(map.image===canvas,'expected the original canvas');
  assert.equal(reads.length,0);
  return {cabin,map,canvas,reads,images,paint};
 }finally{
  for(const [key,descriptor] of saved){
   if(descriptor)Object.defineProperty(globalThis,key,descriptor);
   else Reflect.deleteProperty(globalThis,key);
  }
 }
}

test('iPad traffic snapshots only changed readouts and preserves the display texture',()=>{
 for(const nav of [tablet,mobile]){
  const {cabin,map,reads,images,paint}=fixture(nav);
  const version=map.version,source=map.source;
  cabin.update(driving);
  assert.deepEqual(reads,[[0,0,512,256]]);
  assert.ok(map.image===images[0],'expected the first snapshot');
  assert.equal(map.version,version+1);
  const commands=paint.length;
  assert.ok(commands>0);
  // Same rounded MPH and road block, despite a moving car.
  cabin.update({...driving,s:15,speed:10.01,pose:{...driving.pose,z:823}});
  assert.equal(paint.length,commands);
  assert.equal(reads.length,1);
  assert.ok(map.image===images[0],'expected the first snapshot');
  assert.equal(map.version,version+1);
  const next={...driving,s:16};
  for(const change of [{s:16},{speed:16},{pose:{...driving.pose,road:'Loop Canal'}},{gear:'D'},{siren:2}]){
   Object.assign(next,change);
   const count=reads.length;
   cabin.update(next);
   assert.equal(reads.length,count+1);
   assert.deepEqual(reads.at(-1),[0,0,512,256]);
   assert.equal(cabin.mesh.material.map,map);
   assert.equal(map.source,source);
   assert.ok(map.image===images.at(-1),'expected the latest snapshot');
   assert.ok(map.image!==images[count-1],'snapshot was reused');
   assert.equal(map.version,version+count+1);
  }
  assert.ok(map.isCanvasTexture);
  assert.equal(map.colorSpace,T.SRGBColorSpace);
  assert.equal(map.minFilter,T.LinearFilter);
  assert.equal(map.magFilter,T.LinearFilter);
  assert.equal(map.flipY,true);
  assert.equal(map.premultiplyAlpha,false);
  assert.equal(map.generateMipmaps,false);
 }
});

test('player cabins, desktop, phones and non-Apple touch screens retain the canvas and the same paint operations',()=>{
 const reference=fixture(tablet);
 reference.cabin.update(driving);
 for(const [nav,player] of [[tablet,true],[mobile,true],[{...tablet,maxTouchPoints:0},false],
  [{...tablet,platform:'Win32'},false],[{...mobile,userAgent:'iPhone',platform:'iPhone'},false],[undefined,false]]){
  const {cabin,map,canvas,paint,reads}=fixture(nav,{player});
  const version=map.version;
  cabin.update(driving);
  cabin.update(driving);
  assert.ok(map.image===canvas,'expected the original canvas');
  assert.equal(map.version,version+1);
  assert.deepEqual(paint,reference.paint);
  assert.deepEqual(reads,[]);
 }
});

test('a failed iPad read uses the fresh canvas permanently for that vehicle alone',()=>{
 for(const failAt of [1,2]){
  const {cabin,map,canvas,reads,paint}=fixture(tablet,{failAt});
  const peer=fixture(tablet);
  const version=map.version;
  if(failAt===2){
   cabin.update(driving);
   assert.notEqual(map.image,canvas);
  }
  const car={...driving,speed:18};
  const before=paint.length;
  cabin.update(car);
  assert.ok(paint.length>before);
  assert.equal(reads.length,failAt);
  assert.ok(map.image===canvas,'expected the original canvas');
  assert.equal(map.version,version+failAt);
  cabin.update(car);
  assert.equal(map.version,version+failAt);
  cabin.update({...car,speed:22});
  assert.equal(reads.length,failAt);
  assert.equal(cabin.mesh.material.map,map);
  assert.ok(map.image===canvas,'expected the original canvas');
  assert.equal(map.version,version+failAt+1);
  peer.cabin.update(car);
  assert.equal(peer.reads.length,1);
  assert.ok(peer.map.image===peer.images[0],'peer snapshot changed');
 }
});
