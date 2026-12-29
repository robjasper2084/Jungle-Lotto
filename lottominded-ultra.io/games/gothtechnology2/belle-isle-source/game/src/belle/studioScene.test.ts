import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';

const asset=(file:string)=>read(new URL('../../public/belle/approach/'+file,import.meta.url));
function directory(bytes:Buffer){
 const size=bytes.readUInt32LE();
 assert.ok(size>0&&size<bytes.length-4);
 return {items:JSON.parse(bytes.toString('utf8',4,size+4)),start:(size+7)&~3};
}
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
test('the original set retains 16 collections, wheel tracks, tree instances and the eight cuts',()=>{
 const source=asset('rest.bin');
 assert.equal(hash(source),'35eea6f054a90a552424d6af63cd94902e9785f3eb3307496d989da4a2f7f525');
 const data=gunzipSync(source),{items:scene,start}=directory(data);
 assert.equal(scene.nodes.length,6014);assert.equal(scene.fps,24);assert.equal(scene.frames,864);
 assert.equal(scene.meshes.length,480);assert.equal(scene.materials.length,205);
 let at=start,tris=0,instances=0;
 for(const [i,g] of scene.meshes.entries()){
  if(g.copy){
   assert.ok(g.copy[0]<i);
   assert.equal(scene.meshes[g.copy[0]].n,g.n);assert.equal(g.vb+g.ib,0);
  }else assert.ok(g.vb>0&&g.ib>0);
  assert.ok(g.stride===20||g.stride===24);
  at+=g.vb+g.ib;tris+=g.ni/3;
 }
 assert.equal(at,data.length);assert.equal(tris,4230693);
 let people=0,axles=0;
 const collections=new Set<number>();
 for(const n of scene.nodes){
  collections.add(n.group);
  if(n.mesh!=null)assert.ok(scene.meshes[n.mesh]);
  if(n.parent!=null)assert.ok(scene.nodes[n.parent]);
  if(n.group===10&&n.mesh!=null)instances++;
  if(n.walker)people++;if(n.spin)axles++;
  for(const key of n.keys)assert.ok(key.length===11&&key.every(Number.isFinite));
 }
 // Group 07 is entirely in the shared district package.
 assert.deepEqual([...collections].sort((a,b)=>a-b),[1,2,3,4,5,6,8,9,10,11,12,13,14,15,16]);
 assert.equal(instances,1563*2);assert.equal(people,27);assert.equal(axles,88);
 assert.deepEqual(scene.cameras.map((c:{frame:number})=>c.frame),[1,121,217,337,433,553,649,757]);
 for(const cut of scene.cameras){
  assert.ok(scene.nodes[cut.node].keys.length>1&&cut.fov>0&&cut.fov<90);
 }
});
test('all 19 additional full-size WebPs and the Blender sky are packaged locally',()=>{
 const data=asset('textures.bin');
 assert.equal(hash(data),'6997ebdbf08b7f575b7849fb10428d767c51df3e402270b5a9e50a482ba38f6e');
 const {items,start}=directory(data);
 assert.equal(items.length,19);let at=start;
 for(const image of items){
  assert.equal(data.toString('ascii',at+8,at+12),'WEBP');
  assert.equal(data.readUInt32LE(at+4)+8,image.bytes);at+=image.bytes;
 }
 assert.equal(at,data.length);assert.ok(asset('Jefferson_Sky.hdr').toString('ascii',0,150).includes('-Y 1024 +X 2048'));
});
