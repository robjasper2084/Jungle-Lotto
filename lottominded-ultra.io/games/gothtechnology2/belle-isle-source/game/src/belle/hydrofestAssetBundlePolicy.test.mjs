import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {unzipSync} from 'fflate';
import {HYDRO_ASSET_BUNDLE,HYDRO_ASSET_SOURCES,hydroAssetEntryAllowed,validateHydroAssetBundle} from './hydrofestAssetBundlePolicy.mjs';

const partBytes=await Promise.all(HYDRO_ASSET_BUNDLE.parts.map(part=>readFile(new URL('../../'+part.path.slice(2),import.meta.url))));
const bundle=Buffer.concat(partBytes);
const files=unzipSync(bundle,{filter:hydroAssetEntryAllowed});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

test('the scene archive is pinned and restores all 13 exact original sources',async()=>{
 HYDRO_ASSET_BUNDLE.parts.forEach((part,i)=>{assert.equal(partBytes[i].byteLength,part.bytes);assert.equal(sha(partBytes[i]),part.sha256);});
 assert.equal(bundle.byteLength,HYDRO_ASSET_BUNDLE.bytes);
 assert.equal(sha(bundle),HYDRO_ASSET_BUNDLE.sha256);
 assert(bundle.byteLength<HYDRO_ASSET_BUNDLE.maxBytes);
 const decoded=await validateHydroAssetBundle(files);
 assert(decoded instanceof Map);assert.equal(decoded.size,13);
 assert.equal([...decoded.values()].reduce((n,data)=>n+data.byteLength,0),HYDRO_ASSET_BUNDLE.decodedBytes);
 for(const [path,source] of Object.entries(HYDRO_ASSET_SOURCES)){
  assert.equal(decoded.get(path).byteLength,source.bytes);
  assert.equal(sha(decoded.get(path)),source.sha256);
 }
 // The nested archive is the entire supplied artifact, not just runtime LODs.
 const fleet=unzipSync(decoded.get('./dev-assets/hydrofest/review-fleet.zip'));
 assert.equal(Object.keys(fleet).length,11);
 for(const name of ['BLENDSWAP_LICENSE.txt','README.txt','detailed-model-review.png','original_hull_texture.png','hydroplane-collision.glb'])assert(fleet[name] instanceof Uint8Array,name);
});

test('the pre-inflation filter rejects unexpected names, sizes and codecs',()=>{
 for(const source of Object.values(HYDRO_ASSET_SOURCES)){
  const entry={name:source.entry,originalSize:source.bytes,size:Math.min(source.bytes,HYDRO_ASSET_BUNDLE.maxBytes),compression:8};
  assert.equal(hydroAssetEntryAllowed(entry),true);
  assert.equal(hydroAssetEntryAllowed({...entry,compression:0}),true);
  assert.equal(hydroAssetEntryAllowed({...entry,originalSize:source.bytes+1}),false);
  assert.equal(hydroAssetEntryAllowed({...entry,name:'../'+source.entry}),false);
  assert.equal(hydroAssetEntryAllowed({...entry,compression:12}),false);
  assert.equal(hydroAssetEntryAllowed({...entry,size:HYDRO_ASSET_BUNDLE.maxBytes+1}),false);
 }
 assert.equal(hydroAssetEntryAllowed(null),false);
 assert.equal(hydroAssetEntryAllowed({name:'unexpected.glb',originalSize:1,size:1,compression:0}),false);
});

test('missing, additional, truncated and same-length altered sources fail closed',async()=>{
 const name='belle/map.json',missing={...files};delete missing[name];
 await assert.rejects(validateHydroAssetBundle(missing),/member set/);
 await assert.rejects(validateHydroAssetBundle({...files,'unexpected.glb':new Uint8Array(1)}),/member set/);
 await assert.rejects(validateHydroAssetBundle({...files,[name]:files[name].subarray(1)}),/size changed/);
 const changed=files[name].slice();changed[changed.length-1]^=1;
 await assert.rejects(validateHydroAssetBundle({...files,[name]:changed}),/identity changed/);
});
