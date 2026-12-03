import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,symlink,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildHydroAssetBundle,recoverHydroReviewFleet,readHydroAssetBundle} from './pack-hydrofest-assets.mjs';
import {extractMacArthurBridge,sha256} from './extract-hydrofest-bridge.mjs';
import {HYDRO_ASSET_BUNDLE,HYDRO_ASSET_SOURCES,hydroAssetEntryAllowed,validateHydroAssetBundle} from '../game/src/belle/hydrofestAssetBundlePolicy.mjs';

const require=createRequire(new URL('../game/package.json',import.meta.url)),{unzipSync}=require('fflate');

test('packing all active assets is deterministic and restores every original byte',async()=>{
 const [committed,manifestText]=await Promise.all([readHydroAssetBundle(),readFile(new URL('../game/dev-assets/hydrofest/scene-assets-manifest.json',import.meta.url),'utf8')]);
 // The real fallback path must work with neither standalone dev binary.
 // Only original public sources and the committed bundle are available here.
 const temporary=await mkdtemp(join(tmpdir(),'hydrofest-bundle-test-'));let built;
 try{
  await symlink(fileURLToPath(new URL('../game/public/',import.meta.url)),join(temporary,'public'),'dir');
  await mkdir(join(temporary,'dev-assets/hydrofest'),{recursive:true});
  for(const part of HYDRO_ASSET_BUNDLE.parts)await symlink(fileURLToPath(new URL('../game/'+part.path.slice(2),import.meta.url)),join(temporary,part.path.slice(2)));
  built=await buildHydroAssetBundle({gameRoot:temporary});
 }finally{await rm(temporary,{recursive:true,force:true});}
 assert.deepEqual(Buffer.from(built.zip),committed);
 assert.deepEqual(built.manifest,JSON.parse(manifestText));
 assert.equal(built.zip.byteLength,HYDRO_ASSET_BUNDLE.bytes);
 assert.equal(sha256(built.zip),HYDRO_ASSET_BUNDLE.sha256);
 assert.deepEqual(built.manifest.bundle.parts,HYDRO_ASSET_BUNDLE.parts.map(part=>({file:part.path.split('/').at(-1),bytes:part.bytes,sha256:part.sha256})));
 const files=await validateHydroAssetBundle(unzipSync(built.zip,{filter:hydroAssetEntryAllowed}));
 const landmarks=await readFile(new URL('../game/public/belle/landmarks.glb',import.meta.url));
 for(const [path,source] of Object.entries(HYDRO_ASSET_SOURCES)){
  const original=path.endsWith('/macarthur-bridge.glb')?extractMacArthurBridge(landmarks).glb:
   path.endsWith('/review-fleet.zip')?recoverHydroReviewFleet(committed):
   await readFile(new URL('../game/public/'+path.slice(2),import.meta.url));
  assert.deepEqual(Buffer.from(files.get(path)),Buffer.from(original),path);
  assert.equal(sha256(original),source.sha256,path);
 }
 assert.equal(built.manifest.bundle.decodedBytes,30485166);
 assert.equal(built.manifest.bundle.savedBytes,16400506);
 assert(built.manifest.bundle.reductionPercent>53);
});

test('fleet recovery rejects altered or truncated outer archives before inflation',async()=>{
 const original=await readHydroAssetBundle(),modified=Buffer.from(original);modified[modified.length-1]^=1;
 assert.throws(()=>recoverHydroReviewFleet(modified),/unverified scene bundle/);
 assert.throws(()=>recoverHydroReviewFleet(original.subarray(1)),/unverified scene bundle/);
 const fleet=recoverHydroReviewFleet(original),source=HYDRO_ASSET_SOURCES['./dev-assets/hydrofest/review-fleet.zip'];
 assert.equal(fleet.byteLength,source.bytes);assert.equal(sha256(fleet),source.sha256);
});
