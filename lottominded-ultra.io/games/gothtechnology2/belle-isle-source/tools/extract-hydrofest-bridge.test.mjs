import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {extractMacArthurBridge,parseGlb} from './extract-hydrofest-bridge.mjs';
import {readHydroAssetBundle} from './pack-hydrofest-assets.mjs';
const require=createRequire(new URL('../game/package.json',import.meta.url)),{unzipSync}=require('fflate');

test('the extracted MacArthur asset preserves all authored attributes, indices, imagery and world transforms',async()=>{
 const bytes=await readFile(new URL('../game/public/belle/landmarks.glb',import.meta.url)),source=parseGlb(bytes),{glb,manifest}=extractMacArthurBridge(bytes);
 const bundle=await readHydroAssetBundle();
 const packed=unzipSync(bundle,{filter:entry=>entry.name==='dev-assets/hydrofest/macarthur-bridge.glb'})['dev-assets/hydrofest/macarthur-bridge.glb'];
 assert.deepEqual(Buffer.from(packed),glb,'The shipped packed bridge must equal the lossless extraction');
 const result=parseGlb(Buffer.from(packed));
 assert.equal(manifest.asset.meshes,5);assert.equal(manifest.asset.triangles,154088);assert(glb.length<12*1024*1024);assert.equal(result.json.images.length,1);
 const viewBytes=(parsed,id)=>{const v=parsed.json.bufferViews[id];return parsed.bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);};
 for(let i=0;i<manifest.nodes.length;i++){
  const original=source.json.nodes[manifest.nodes[i].sourceNode],copy=result.json.nodes[i];
  assert.deepEqual({...copy,mesh:original.mesh},original);
  const a=source.json.meshes[original.mesh].primitives,b=result.json.meshes[copy.mesh].primitives;assert.equal(a.length,b.length);
  for(let p=0;p<a.length;p++)for(const key of [...Object.keys(a[p].attributes),'indices']){
   const sourceId=key==='indices'?a[p].indices:a[p].attributes[key],targetId=key==='indices'?b[p].indices:b[p].attributes[key];
   const x=source.json.accessors[sourceId],y=result.json.accessors[targetId];assert.deepEqual({...y,bufferView:x.bufferView},x);assert.deepEqual(viewBytes(source,x.bufferView),viewBytes(result,y.bufferView));
  }
 }
 const sourceImage=source.json.images.find(i=>i.name===result.json.images[0].name);assert(sourceImage);assert.deepEqual(viewBytes(source,sourceImage.bufferView),viewBytes(result,result.json.images[0].bufferView));
 const corrupted=Buffer.from(bytes);corrupted[corrupted.length-5]^=1;assert.throws(()=>extractMacArthurBridge(corrupted),/source identity changed/);
});
