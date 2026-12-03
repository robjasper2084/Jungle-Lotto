import {inspectHydroGlb,validateHydroAsset} from './hydrofestAssetPolicy.mjs';
// Development review only. These exact digests identify the supplied recovered
// detail pack; no arbitrary ZIP contents or user-defined asset URLs are loaded.
export const REVIEW_PACK_ID='hydrofest-recovered-detail-review-01';
export const REVIEW_FILES=Object.freeze({
 LOD0:Object.freeze({file:'hydroplane-lod0.glb',bytes:1415316,triangles:5914,sha256:'4e1a7f0293bd79ef51cbc5393d03c491a072cdd2a716fb7c0ef5927df8c124b4'}),
 LOD1:Object.freeze({file:'hydroplane-lod1.glb',bytes:1284448,triangles:4428,sha256:'cc372c2195e1d5ae486c17a12b4289d69f6155412e0f97bdf82f507eacaaa5fd'}),
 LOD2:Object.freeze({file:'hydroplane-lod2.glb',bytes:1017620,triangles:3952,sha256:'b001b0eda35f65768eaaecb7458780499dae5ab7397136da6011b0db52eacece'}),
 collision:Object.freeze({file:'hydroplane-collision.glb',bytes:3572,triangles:92,sha256:'869818757b2531c795ffa78c55f3d5291d800060c279421d95c56cd05d68b4d2'})
});
export const MAX_REVIEW_ZIP_BYTES=8*1024*1024;
export const MAX_REVIEW_MANIFEST_BYTES=32768;
function reviewAssert(ok,msg){if(!ok)throw Error(msg);}
export function reviewEntryAllowed(entry){
 if(!entry||!Number.isSafeInteger(entry.originalSize)||entry.originalSize<=0)return false;
 if(entry.name==='manifest.json')return entry.originalSize<=MAX_REVIEW_MANIFEST_BYTES;
 return Object.values(REVIEW_FILES).some(f=>f.file===entry.name&&f.bytes===entry.originalSize);
}
export function validateReviewManifest(manifest){
 reviewAssert(manifest?.assetPackId===REVIEW_PACK_ID&&manifest.productionReady===false&&manifest.requireTextures===true,'Wrong review pack or unapproved status');
 for(const [tier,expected] of Object.entries(REVIEW_FILES)){
  const entry=manifest.assets?.[tier];
  reviewAssert(entry?.file===expected.file&&entry.bytes===expected.bytes&&entry.triangles===expected.triangles&&entry.sha256===expected.sha256,'Review manifest mismatch: '+tier);
 }
 return true;
}
export async function validateReviewArchive(files){
 const raw=files['manifest.json'];
 reviewAssert(raw instanceof Uint8Array&&raw.byteLength>0&&raw.byteLength<=MAX_REVIEW_MANIFEST_BYTES,'Missing or oversized review manifest');
 const manifest=JSON.parse(new TextDecoder().decode(raw));validateReviewManifest(manifest);
 reviewAssert(globalThis.crypto?.subtle,'Secure-context SHA-256 is unavailable');
 const models={};
 for(const [tier,expected] of Object.entries(REVIEW_FILES)){
  const data=files[expected.file];reviewAssert(data instanceof Uint8Array&&data.byteLength===expected.bytes,'Missing or wrong-size review model: '+tier);
  const digest=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',data));
  const hex=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
  reviewAssert(hex===expected.sha256,'Review asset hash mismatch: '+tier);
  const report=inspectHydroGlb(data);
  reviewAssert(report.triangles===expected.triangles,'Review triangle count mismatch: '+tier);
  validateHydroAsset(report,tier,{requireTextures:true});
  // The enclosing collision mesh is checked but deliberately not used by simulation.
  if(tier!=='collision')models[tier]=data;
 }
 return models;
}
/** Hysteresis avoids LOD flicker when competitors cross distance boundaries. */
export function selectReviewLod(current,distance,player=false){
 if(player)return 0;
 if(!Number.isFinite(distance)||distance<0)throw RangeError('Invalid LOD camera distance');
 if(current===0)return distance>230?2:distance>90?1:0;
 if(current===1)return distance<70?0:distance>230?2:1;
 if(current===2)return distance<70?0:distance<190?1:2;
 throw RangeError('Invalid current LOD');
}
