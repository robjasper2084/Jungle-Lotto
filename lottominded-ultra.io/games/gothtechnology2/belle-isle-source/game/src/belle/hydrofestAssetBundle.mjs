import {HYDRO_ASSET_BUNDLE,HYDRO_ASSET_SOURCES,hydroAssetEntryAllowed,validateHydroAssetBundle} from './hydrofestAssetBundlePolicy.mjs';

// Compression is a transport concern only. All consumers receive the exact
// original file bytes, including embedded images, animation and collision data.
let pending=null,entries=null;
const consumed=new Set();
const stats={mode:'lossless-source-bytes',bundleBytes:0,decodedBytes:0,verifiedFiles:0,byteIdentityVerified:false,errors:[]};
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');

async function prepareBundle(){
 if(!pending)pending=(async()=>{
  try{
   const partitions=await Promise.all(HYDRO_ASSET_BUNDLE.parts.map(async part=>{
    const response=await fetch(part.path);
    if(!response.ok)throw Error('Hydrofest asset bundle unavailable: '+response.status);
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.byteLength!==part.bytes||await digest(bytes)!==part.sha256)throw Error('Hydrofest bundle part changed: '+part.path);
    return bytes;
   }));
   const compressed=new Uint8Array(HYDRO_ASSET_BUNDLE.bytes);let offset=0;
   for(const bytes of partitions){compressed.set(bytes,offset);offset+=bytes.byteLength;}
   if(offset!==compressed.byteLength)throw Error('Incomplete Hydrofest bundle');
   if(compressed.byteLength!==HYDRO_ASSET_BUNDLE.bytes||compressed.byteLength>HYDRO_ASSET_BUNDLE.maxBytes)throw Error('Hydrofest bundle size changed');
   if(await digest(compressed)!==HYDRO_ASSET_BUNDLE.sha256)throw Error('Hydrofest bundle source changed');
   const {unzip}=await import('fflate');
   const files=await new Promise((resolve,reject)=>unzip(compressed,{filter:hydroAssetEntryAllowed},(error,files)=>error?reject(error):resolve(files)));
   entries=await validateHydroAssetBundle(files);
   stats.bundleBytes=compressed.byteLength;stats.decodedBytes=HYDRO_ASSET_BUNDLE.decodedBytes;
   stats.verifiedFiles=entries.size;stats.byteIdentityVerified=true;
  }catch(error){stats.errors.push(String(error));throw error;}
 })();
 await pending;
}

export async function loadHydroAssetBytes(path){
 if(!Object.hasOwn(HYDRO_ASSET_SOURCES,path))throw Error('Unknown Hydrofest source asset: '+path);
 await prepareBundle();
 const bytes=entries.get(path);
 if(!bytes)throw Error('Hydrofest source bytes already released: '+path);
 return bytes;
}

export async function loadHydroAssetBuffer(path){
 const bytes=await loadHydroAssetBytes(path);
 return bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
}

// Parsed geometry and textures own their source data after loading; the bundle
// must not retain a second complete 30 MB copy for the rest of the race.
export function releaseHydroAssetBytes(path){
 if(entries?.delete(path))consumed.add(path);
}

export function getHydroAssetStats(){
 return {...stats,errors:[...stats.errors],releasedFiles:consumed.size,retainedSourceBytes:entries?[...entries.values()].reduce((n,bytes)=>n+bytes.byteLength,0):0};
}
