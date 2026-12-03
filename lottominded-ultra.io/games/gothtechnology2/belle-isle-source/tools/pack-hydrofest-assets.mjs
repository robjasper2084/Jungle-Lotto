// Pack the exact active Hydrofest sources. Decoding restores every original
// byte, including the complete supplied review archive and its license files.
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {extractMacArthurBridge,sha256} from './extract-hydrofest-bridge.mjs';
import {HYDRO_ASSET_BUNDLE,HYDRO_ASSET_SOURCES,hydroAssetEntryAllowed,validateHydroAssetBundle} from '../game/src/belle/hydrofestAssetBundlePolicy.mjs';

const require=createRequire(new URL('../game/package.json',import.meta.url));
const {zipSync,unzipSync}=require('fflate');
const GAME=resolve(dirname(fileURLToPath(import.meta.url)),'../game');
const FLEET_PATH='./dev-assets/hydrofest/review-fleet.zip';
const BRIDGE_PATH='./dev-assets/hydrofest/macarthur-bridge.glb';
const PART_BYTES=8*1024*1024;
const sourceAssert=(bytes,source)=>{
 if(bytes.byteLength!==source.bytes||sha256(bytes)!==source.sha256)throw Error('Original Hydrofest source identity changed: '+source.entry);
 return bytes;
};

/** Parts only address upload-message limits. Reassembly restores the original
 * ZIP byte stream before any ZIP parsing or source inflation. */
export async function readHydroAssetBundle(gameRoot=GAME){
 const parts=await Promise.all(HYDRO_ASSET_BUNDLE.parts.map(async part=>{
  const bytes=await readFile(resolve(gameRoot,part.path));
  if(bytes.byteLength!==part.bytes||sha256(bytes)!==part.sha256)throw Error('Hydrofest bundle part identity changed: '+part.path);
  return bytes;
 }));
 const zip=Buffer.concat(parts);
 if(zip.byteLength!==HYDRO_ASSET_BUNDLE.bytes||sha256(zip)!==HYDRO_ASSET_BUNDLE.sha256)throw Error('Assembled Hydrofest scene bundle identity changed');
 return zip;
}

/** Recover the unchanged supplied ZIP when its standalone copy is omitted.
 * Archive identity is checked before inflation; only its exact member opens. */
export function recoverHydroReviewFleet(bundle){
 if(bundle.byteLength!==HYDRO_ASSET_BUNDLE.bytes||sha256(bundle)!==HYDRO_ASSET_BUNDLE.sha256)throw Error('Cannot recover fleet from an unverified scene bundle');
 const source=HYDRO_ASSET_SOURCES[FLEET_PATH];
 const files=unzipSync(bundle,{filter:entry=>entry.name===source.entry&&hydroAssetEntryAllowed(entry)});
 const fleet=files[source.entry];
 if(!(fleet instanceof Uint8Array))throw Error('Scene bundle is missing the original review archive');
 return sourceAssert(fleet,source);
}

/** No network access. An explicit fleet source takes priority; otherwise use
 * the original standalone file, or recover it from the committed scene ZIP.
 * bundleSource explicitly exercises the recovery path during verification. */
export async function buildHydroAssetBundle({gameRoot=GAME,fleetSource,bundleSource}={}){
 const root=resolve(gameRoot);let fleet;
 if(fleetSource)fleet=await readFile(resolve(fleetSource));
 else if(bundleSource)fleet=recoverHydroReviewFleet(await readFile(resolve(bundleSource)));
 else{
  try{fleet=await readFile(resolve(root,FLEET_PATH));}
  catch(error){if(error.code!=='ENOENT')throw error;fleet=recoverHydroReviewFleet(await readHydroAssetBundle(root));}
 }
 sourceAssert(fleet,HYDRO_ASSET_SOURCES[FLEET_PATH]);
 const originalLandmarks=await readFile(resolve(root,'public/belle/landmarks.glb'));
 const bridge=extractMacArthurBridge(originalLandmarks).glb;
 const sourceBytes=new Map();
 for(const [path,source] of Object.entries(HYDRO_ASSET_SOURCES)){
  const bytes=path===FLEET_PATH?fleet:path===BRIDGE_PATH?bridge:await readFile(resolve(root,'public',path.slice(2)));
  sourceBytes.set(path,sourceAssert(bytes,source));
 }
 // DOS ZIP timestamps have no timezone field. Construct this local calendar
 // value to produce identical metadata in UTC, Detroit and native CI hosts.
 const mtime=new Date(2020,0,1,0,0,0),entries={};
 for(const [path,source] of Object.entries(HYDRO_ASSET_SOURCES)){
  // Avoid recompressing already compressed images/ZIPs for <0.3% savings.
  // STORE preserves their exact bytes and avoids an extra decoding layer.
  const level=/\.(zip|png|webp)$/.test(path)?0:9;
  entries[source.entry]=[sourceBytes.get(path),{level,mtime}];
 }
 const zip=zipSync(entries,{level:9,mtime}),metadata=new Map();
 const restored=unzipSync(zip,{filter:entry=>{metadata.set(entry.name,entry);return hydroAssetEntryAllowed(entry);}});
 const verified=await validateHydroAssetBundle(restored);
 for(const [path,bytes] of sourceBytes)if(!Buffer.from(verified.get(path)).equals(Buffer.from(bytes)))throw Error('Lossless round-trip mismatch: '+path);
 const files=Object.entries(HYDRO_ASSET_SOURCES).map(([path,source])=>({path,...source,compression:metadata.get(source.entry).compression===0?'store':'deflate',compressedBytes:metadata.get(source.entry).size}));
 const rawBytes=files.reduce((sum,file)=>sum+file.bytes,0),compressedPayloadBytes=files.reduce((sum,file)=>sum+file.compressedBytes,0);
 const parts=[];for(let offset=0;offset<zip.byteLength;offset+=PART_BYTES){const bytes=zip.subarray(offset,offset+PART_BYTES);parts.push({file:'scene-assets.zip.'+String(parts.length+1).padStart(3,'0'),bytes:bytes.byteLength,sha256:sha256(bytes)});}
 const manifest={version:1,purpose:'Development-only byte-exact Hydrofest asset transport',codec:'ZIP STORE / DEFLATE level 9 (fflate 0.8.3)',zipTimestamp:'2020-01-01 00:00:00',
  bundle:{file:'scene-assets.zip',bytes:zip.byteLength,sha256:sha256(zip),parts,assembly:'Concatenate parts in listed order; no additional compression or encoding',files:files.length,decodedBytes:rawBytes,compressedPayloadBytes,containerBytes:zip.byteLength-compressedPayloadBytes,savedBytes:rawBytes-zip.byteLength,reductionPercent:Number(((1-zip.byteLength/rawBytes)*100).toFixed(4))},
  preservation:{decodedFiles:'All 13 original files are byte-for-byte identical',reviewArchive:'Entire original ZIP retained, including license and authoring/review assets',geometry:'Unchanged vertices, indices, normals, UVs and transforms',textures:'Unchanged encoded image bytes and decoded pixels',materials:'Unchanged definitions and texture state',physics:'Unchanged collision, course and simulation data'},files};
 return {zip,manifest};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2);let fleetSource;
 if(args.length){if(args.length!==2||args[0]!=='--fleet')throw Error('Usage: node tools/pack-hydrofest-assets.mjs [--fleet /path/to/original-review.zip]');fleetSource=args[1];}
 const {zip,manifest}=await buildHydroAssetBundle({fleetSource}),directory=resolve(GAME,'dev-assets/hydrofest');
 await mkdir(directory,{recursive:true});
 let offset=0;for(const part of manifest.bundle.parts){await writeFile(resolve(directory,part.file),zip.subarray(offset,offset+part.bytes));offset+=part.bytes;}
 await writeFile(resolve(directory,'scene-assets-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 await rm(resolve(directory,'scene-assets.zip'),{force:true});
 console.log(JSON.stringify(manifest.bundle));
}
