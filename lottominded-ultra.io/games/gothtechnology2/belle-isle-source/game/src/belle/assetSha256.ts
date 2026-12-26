/** Keep the same digest contract when testing on a tablet over local HTTP.
 * HTTPS builds and localhost use Web Crypto. Never mask a native failure. */
export async function assetSha256(raw:ArrayBuffer){
 const subtle=globalThis.crypto?.subtle;
 let bytes:Uint8Array;
 if(subtle)bytes=new Uint8Array(await subtle.digest('SHA-256',raw));
 else{
  if(globalThis.isSecureContext!==false||globalThis.location?.protocol!=='http:')
   throw Error('Crypto SHA-256 unavailable; refusing unchecked asset');
  const {sha256}=await import('@noble/hashes/sha2.js');
  bytes=sha256(new Uint8Array(raw));
 }
 return Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
}
