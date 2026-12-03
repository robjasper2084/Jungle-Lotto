// Call only on freshly parsed, validated GLTFs, before renderer.initTexture or
// rendering. Texture.source is part of Three's GPU allocation cache key; changing
// it after an upload would invalidate the renderer's ownership bookkeeping.
const textureFields=['mapping','channel','wrapS','wrapT','wrapR','magFilter','minFilter','anisotropy','internalFormat','format','type','generateMipmaps','premultiplyAlpha','flipY','unpackAlignment','colorSpace','rotation','matrixAutoUpdate'];
function requireValue(ok,message){if(!ok)throw Error('Hydro fleet texture sharing: '+message);}
function bytesOf(input){
 if(input instanceof ArrayBuffer)return new Uint8Array(input);
 requireValue(ArrayBuffer.isView(input),'expected GLB bytes');
 return new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
}
function embeddedImages(input,parser){
 const bytes=bytesOf(input),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 requireValue(bytes.length>=20&&view.getUint32(0,true)===0x46546c67&&view.getUint32(4,true)===2&&view.getUint32(8,true)===bytes.length,'invalid GLB header');
 let json=null,bin=null;
 for(let offset=12;offset<bytes.length;){
  requireValue(offset+8<=bytes.length,'truncated GLB chunk');
  const length=view.getUint32(offset,true),kind=view.getUint32(offset+4,true);offset+=8;
  requireValue(length%4===0&&offset+length<=bytes.length,'invalid GLB chunk bounds');
  if(kind===0x4e4f534a){requireValue(!json,'duplicate JSON chunk');json=JSON.parse(new TextDecoder().decode(bytes.subarray(offset,offset+length)));}
  if(kind===0x004e4942){requireValue(!bin,'duplicate binary chunk');bin=bytes.subarray(offset,offset+length);}
  offset+=length;
 }
 requireValue(json&&bin&&parser?.json&&parser.associations instanceof Map,'missing parsed GLTF associations');
 const parsedBody=parser.extensions?.KHR_binary_glTF?.body;
 requireValue(parsedBody instanceof ArrayBuffer&&parsedBody.byteLength===bin.length,'missing matching parsed GLB binary');
 const parsedBin=new Uint8Array(parsedBody);
 // The parser may annotate mesh/node definitions. Image addressing must remain
 // identical to the verified input; do not infer identity from material names.
 for(const key of ['images','textures','samplers','bufferViews','buffers'])requireValue(JSON.stringify(json[key])===JSON.stringify(parser.json[key]),'GLTF image definitions do not match source bytes');
 return (json.images??[]).map(image=>{
  if(image.mimeType!=='image/png'||!Number.isSafeInteger(image.bufferView))return null;
  const span=json.bufferViews?.[image.bufferView],offset=span?.byteOffset??0,length=span?.byteLength;
  requireValue(span&&span.buffer===0&&Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(length)&&length>=24&&offset+length<=bin.length,'invalid embedded PNG bounds');
  const png=bin.subarray(offset,offset+length),header=new DataView(png.buffer,png.byteOffset,png.byteLength);
  // Equal JSON addresses do not prove that these are the bytes the loader
  // decoded. Reject swapped or edited image payloads before sharing Sources.
  requireValue(png.every((byte,index)=>byte===parsedBin[offset+index]),'embedded PNG differs from parsed image bytes');
  requireValue(header.getUint32(0)===0x89504e47&&header.getUint32(4)===0x0d0a1a0a&&header.getUint32(8)===13&&header.getUint32(12)===0x49484452,'invalid embedded PNG header');
  const width=header.getUint32(16),height=header.getUint32(20);requireValue(width>0&&height>0,'invalid PNG dimensions');
  return {bytes:png,width,height};
 });
}
function textureSignature(texture,parser){
 // Keep all sampler, upload and UV state independent. Even different UV
 // transforms are conservatively excluded, although Three can share their data.
 const values=textureFields.map(key=>texture[key]??null);
 for(const key of ['offset','repeat','center','matrix'])values.push(texture[key].toArray());
 values.push(texture.source.version,texture.source.dataReady,!!parser.textureLoader?.isImageBitmapLoader,parser.textureLoader?.options??null);
 requireValue(values.flat(Infinity).every(value=>typeof value!=='number'||Number.isFinite(value)),'non-finite texture state');
 return JSON.stringify(values);
}
function texturesIn(gltf){
 const textures=new Set();
 for(const root of gltf.scenes??[gltf.scene]){
  requireValue(root?.isObject3D,'missing parsed scene');
  root.traverse(node=>{for(const material of node.material?(Array.isArray(node.material)?node.material:[node.material]):[])for(const value of Object.values(material))if(value?.isTexture)textures.add(value);});
 }
 return textures;
}
/** Share immutable embedded PNG data between the verified review fleet LODs.
 * Every Texture, material, binding, sampler and UV transform keeps its identity.
 * All validation/hashing completes before any source is changed. This owns no
 * global cache and installs no disposal hooks: Three reference-counts GPU data
 * by Source and upload state. ImageBitmaps are deliberately not closed here;
 * the caller or GLTF parser may still hold references that this API cannot see.
 */
export async function shareHydroFleetTextures(parsedGLTFs,sourceBytesInSameOrder){
 requireValue(Array.isArray(parsedGLTFs)&&parsedGLTFs.length>0&&Array.isArray(sourceBytesInSameOrder)&&parsedGLTFs.length===sourceBytesInSameOrder.length,'expected matching GLTF and byte arrays');
 requireValue(globalThis.crypto?.subtle,'SHA-256 unavailable');
 const allTextures=new Set(),candidates=[];
 for(let i=0;i<parsedGLTFs.length;i++){
  const gltf=parsedGLTFs[i],images=embeddedImages(sourceBytesInSameOrder[i],gltf?.parser),hashes=new Map();
  for(const texture of texturesIn(gltf)){
   allTextures.add(texture);
   const association=gltf.parser.associations.get(texture),definition=gltf.parser.json.textures?.[association?.textures],image=images[definition?.source];
   if(!image||!texture.source?.isSource||texture.isDataTexture||texture.isCompressedTexture||texture.isVideoTexture||texture.isRenderTargetTexture||texture.mipmaps.length||texture.onUpdate)continue;
   requireValue(texture.image?.width===image.width&&texture.image?.height===image.height,'decoded image dimensions do not match embedded PNG');
   if(!hashes.has(image))hashes.set(image,globalThis.crypto.subtle.digest('SHA-256',image.bytes).then(digest=>Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')));
   candidates.push({texture,image,hash:hashes.get(image),signature:textureSignature(texture,gltf.parser)});
  }
 }
 await Promise.all(candidates.map(async candidate=>{candidate.key=(await candidate.hash)+':'+candidate.signature;}));
 const sourcesBefore=new Set([...allTextures].map(texture=>texture.source)),canonical=new Map(),plan=[];
 for(const candidate of candidates){
  const first=canonical.get(candidate.key);
  if(!first)canonical.set(candidate.key,candidate);
  else if(candidate.texture.source!==first.texture.source)plan.push({texture:candidate.texture,source:first.texture.source});
 }
 for(const change of plan)change.texture.source=change.source;
 const sourcesAfter=new Set([...allTextures].map(texture=>texture.source));
 // Counts describe the source graph, not a measured GPU allocation. Actual
 // residency depends on the selected team and which maps the scene uploads.
 return {textures:allTextures.size,eligibleTextures:candidates.length,uniqueImages:new Set(candidates.map(candidate=>candidate.key.split(':',1)[0])).size,sourcesBefore:sourcesBefore.size,sourcesAfter:sourcesAfter.size,sharedSources:sourcesBefore.size-sourcesAfter.size,sharedTextures:plan.length,imageBitmapsClosed:0};
}
