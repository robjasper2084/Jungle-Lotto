// Development-only lossless transport. These are the original file bytes,
// including the complete supplied review ZIP and every texture/geometry byte.
// No image transcoding, mesh quantization, lower LOD or material changes.
export const HYDRO_ASSET_BUNDLE=Object.freeze({
 path:'./dev-assets/hydrofest/scene-assets.zip',
 bytes:14084660,
 sha256:'2db0b8c28255c59bb7a0761b2bcf5d95aa38b15e84be8ddb9ea15fb8a73a3cb7',
 parts:Object.freeze([
  Object.freeze({path:'./dev-assets/hydrofest/scene-assets.zip.001',bytes:8388608,sha256:'d097e6db154048ea89d663ad019f02e7ca404ecdd9599f7752e31782011720d0'}),
  Object.freeze({path:'./dev-assets/hydrofest/scene-assets.zip.002',bytes:5696052,sha256:'d1702aed76b50576dc03aeb61c85fd6aa3ea5498fe02840ef3b9105bb6bd4640'}),
 ]),
 maxBytes:16*1024*1024,
 decodedBytes:30485166,
 fileCount:13
});
export const HYDRO_ASSET_SOURCES=Object.freeze({
 './dev-assets/hydrofest/macarthur-bridge.glb':Object.freeze({entry:'dev-assets/hydrofest/macarthur-bridge.glb',bytes:10104436,sha256:'32dcd903e45aebaeab141ea23c002e9e202d50e7826c9f1f6cc1eff8da35806c'}),
 './dev-assets/hydrofest/review-fleet.zip':Object.freeze({entry:'dev-assets/hydrofest/review-fleet.zip',bytes:5169454,sha256:'1b4d276e09a93a7aeb62976c554d0d78b2f693e1fb02f180e66981297f1228a2'}),
 './belle/vehicles/hydroplane.glb':Object.freeze({entry:'belle/vehicles/hydroplane.glb',bytes:635916,sha256:'e4127d1ded87fd8f0c9bbb29839f2ffb8f3488e01fb9c2804a552de957389b48'}),
 './belle/detroit-skyline.glb':Object.freeze({entry:'belle/detroit-skyline.glb',bytes:2788944,sha256:'987a3366c0964856615cb14ac51c010a615da42a00fd7b06fd2480f8cafd30a1'}),
 './belle/yacht-club.glb':Object.freeze({entry:'belle/yacht-club.glb',bytes:8144556,sha256:'47ddd0f03c1ed24fd2abb55e01cff4b43efd8fb35775d846b6c1bd5d320a1f12'}),
 './belle/map.json':Object.freeze({entry:'belle/map.json',bytes:988881,sha256:'eb36e093fc477055c217025668403fc5d2c422bfdc9d9021769192dbb5660d87'}),
 './belle/nature/manifest.json':Object.freeze({entry:'belle/nature/manifest.json',bytes:3220,sha256:'618286cb9fb128cc312efe2549f3955e048ce3b4b1abba5f98a1f7ace0e5e4a8'}),
 './belle/nature/placements.json':Object.freeze({entry:'belle/nature/placements.json',bytes:1080179,sha256:'00dfa32a912db9b9da502c4823d5857075573223fe6642acce9b9806e60c2966'}),
 './belle/nature/maple-far.png':Object.freeze({entry:'belle/nature/maple-far.png',bytes:352775,sha256:'5203c03341603fabfc9b082cc8307c3223c8eb52ee5be398454575be0eb7efdd'}),
 './belle/nature/willow-far.png':Object.freeze({entry:'belle/nature/willow-far.png',bytes:335945,sha256:'2a1a85c6378b6463cb551d93c424bd2f2db8808731cd76e7994f724fa915ed54'}),
 './belle/nature/birch-far.png':Object.freeze({entry:'belle/nature/birch-far.png',bytes:289933,sha256:'476db7cf6c8fa1d15eb776c7d5f18e5c51a1b8d71a382b75f8aa030f722e3290'}),
 './belle/nature/pine-far.png':Object.freeze({entry:'belle/nature/pine-far.png',bytes:297193,sha256:'499ab336a3db4034e373b0866213442677e04e6edb53f85c70b50e0680a7eba7'}),
 './belle/skins/water-normal.webp':Object.freeze({entry:'belle/skins/water-normal.webp',bytes:293734,sha256:'62574c8e014ccfa92c85cfd4a48a50921adac515998dd4dea71a3ddf6683bf6c'}),
});
const entries=new Map(Object.values(HYDRO_ASSET_SOURCES).map(source=>[source.entry,source]));

/** Use as the fflate unzip filter before allocating any decoded member. */
export function hydroAssetEntryAllowed(entry){
 const source=entry&&entries.get(entry.name);
 return !!source&&entry.originalSize===source.bytes&&
  (entry.compression===undefined||entry.compression===0||entry.compression===8)&&
  (entry.size===undefined||Number.isSafeInteger(entry.size)&&entry.size>0&&entry.size<=HYDRO_ASSET_BUNDLE.maxBytes);
}

/** Verify all original identities after the archive itself has been checked.
 * The returned Map uses the same logical URLs as the pre-bundle loaders. */
export async function validateHydroAssetBundle(files){
 if(!files||typeof files!=='object'||Array.isArray(files))throw Error('Missing Hydrofest scene bundle entries');
 const names=Object.keys(files);
 if(names.length!==HYDRO_ASSET_BUNDLE.fileCount||names.some(name=>!entries.has(name)))throw Error('Unexpected Hydrofest scene bundle member set');
 let total=0;
 for(const [name,source] of entries){
  const bytes=files[name];
  if(!(bytes instanceof Uint8Array)||bytes.byteLength!==source.bytes)throw Error('Hydrofest asset size changed: '+name);
  total+=bytes.byteLength;
 }
 if(total!==HYDRO_ASSET_BUNDLE.decodedBytes)throw Error('Hydrofest decoded byte budget changed');
 if(!globalThis.crypto?.subtle)throw Error('Secure-context SHA-256 is unavailable');
 return new Map(await Promise.all(Object.entries(HYDRO_ASSET_SOURCES).map(async([path,source])=>{
  const bytes=files[source.entry],hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==source.sha256)throw Error('Hydrofest asset identity changed: '+source.entry);
  return [path,bytes];
 })));
}
