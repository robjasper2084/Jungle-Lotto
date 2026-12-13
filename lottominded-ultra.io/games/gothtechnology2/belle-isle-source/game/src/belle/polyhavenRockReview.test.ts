import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,IcosahedronGeometry} from 'three';
import {readFileSync} from 'node:fs';
import {REVIEW_ROCK_FILES,equalRockImage,fitRockReviewGeometry} from './polyhavenRockReview.ts';

test('rock art fits existing registered boulder radius and height without changing source geometry',()=>{
 const source=new BoxGeometry(4,8,3);source.translate(5,8,-4);source.computeBoundingBox();
 const before=source.boundingBox!.clone(),result=fitRockReviewGeometry(source);
 assert.deepEqual(source.boundingBox,before);
 const p=result.getAttribute('position');
 for(let i=0;i<p.count;i++){
  assert(Math.hypot(p.getX(i),p.getZ(i))<=.780001);
  assert(p.getY(i)>=-.420001&&p.getY(i)<=.660001);
 }
 assert(Math.abs(result.boundingBox!.min.y+.42)<1e-5);
 assert(Math.abs(result.boundingBox!.max.y-.66)<1e-5);
});
test('excessive mesh density is rejected instead of loading a full scan',()=>{
 assert.throws(()=>fitRockReviewGeometry(new IcosahedronGeometry(1,10)),/triangle budget/);
});

test('rock sharing matches complete shipped images, including unaligned bytes',()=>{
 const images=REVIEW_ROCK_FILES.flatMap(file=>{
  const glb=readFileSync('public/belle/polyhaven-review/'+file);
  const end=20+glb.readUInt32LE(12),json=JSON.parse(glb.subarray(20,end).toString());
  return json.images.map(({bufferView}:{bufferView:number})=>{
   const {byteOffset=0,byteLength}=json.bufferViews[bufferView];
   return glb.subarray(end+8+byteOffset,end+8+byteOffset+byteLength);
  }) as Buffer[];
 });
 const buffers=images.map(image=>new Uint8Array(image).buffer);
 let shared=0;
 for(let i=0;i<images.length;i++)for(let j=0;j<i;j++){
  const match=equalRockImage(buffers[i],buffers[j]);
  assert.equal(match,images[i].equals(images[j]));
  if(match)shared++;
 }
 assert.equal(shared,3);
 for(let size=1;size<=12;size++)for(let index=0;index<size;index++){
  const a=new ArrayBuffer(size),b=a.slice(0);
  assert(equalRockImage(a,b));new Uint8Array(b)[index]=1;
  assert(!equalRockImage(a,b));
 }
});
