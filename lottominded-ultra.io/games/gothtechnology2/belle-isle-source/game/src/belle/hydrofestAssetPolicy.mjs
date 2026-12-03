// Asset budgets for a staged, manually reviewed Blender export. Never changes production assets.
export const HYDRO_ASSET_BUDGETS=Object.freeze({LOD0:30000,LOD1:14000,LOD2:4500,collision:128,maxTextureSide:2048,maxPrimitives:24,maxMaterials:12});
export const HYDRO_ANCHORS=Object.freeze(['Driver_Eye','Driver_Hip','Helm_Wheel','Cockpit_Display','Jet_Port','Jet_Starboard','Nav_Port','Nav_Starboard']);
export const HYDRO_MODEL_BASELINE=Object.freeze({gitBlob:'466c6a99d3bf12f5119eafdadb309fc61caba4e7',bytes:635916,triangles:16298,meshes:14,primitives:14,materials:10,textures:0,lengthM:9.2,beamM:4.2,heightM:2.4,source:'Existing LottoMind 2084 hydroplane.glb, not Boat(1).zip'});
const assetFail=(ok,msg)=>{if(!ok)throw Error(msg);};
function assetTriangleCount(gltf,primitive){
 const n=gltf.accessors?.[primitive.indices??primitive.attributes?.POSITION]?.count,mode=primitive.mode??4;
 assetFail(Number.isSafeInteger(n)&&n>=3&&[4,5,6].includes(mode),'Non-triangle or invalid primitive');
 if(mode===4){assetFail(n%3===0,'Incomplete triangle');return n/3;}return n-2;
}
export function inspectHydroGlb(bytes){
 const b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),d=new DataView(b.buffer,b.byteOffset,b.byteLength);
 assetFail(b.length>=20&&d.getUint32(0,true)===0x46546c67&&d.getUint32(4,true)===2&&d.getUint32(8,true)===b.length,'Invalid GLB2 header');
 const n=d.getUint32(12,true);assetFail(n%4===0&&20+n<=b.length&&d.getUint32(16,true)===0x4e4f534a,'Invalid GLB JSON chunk');
 const j=JSON.parse(new TextDecoder().decode(b.subarray(20,20+n)));
 assetFail(j.asset?.version==='2.0'&&Array.isArray(j.nodes)&&Array.isArray(j.meshes)&&Array.isArray(j.scenes),'Invalid glTF scene');
 const roots=j.scenes[j.scene??0]?.nodes,seen=new Set(),names=new Map();let triangles=0,primitives=0;const materialIds=new Set();
 assetFail(Array.isArray(roots),'Missing active scene');
 function visit(i){
  assetFail(Number.isSafeInteger(i)&&i>=0&&i<j.nodes.length&&!seen.has(i),'Duplicate or invalid scene node');seen.add(i);
  const node=j.nodes[i];if(node.name)names.set(node.name,(names.get(node.name)??0)+1);
  if(node.mesh!==undefined){const mesh=j.meshes[node.mesh];assetFail(Array.isArray(mesh?.primitives)&&mesh.primitives.length>0,'Missing mesh');for(const p of mesh.primitives){triangles+=assetTriangleCount(j,p);primitives++;if(p.material!==undefined)materialIds.add(p.material);}}
  for(const child of node.children??[])visit(child);
 }
 for(const root of roots)visit(root);
 const images=[];let bin=null;
 if(20+n<b.length){const pos=20+n;assetFail(pos+8<=b.length&&d.getUint32(pos+4,true)===0x004e4942,'Invalid binary chunk');const size=d.getUint32(pos,true);assetFail(pos+8+size===b.length,'Invalid binary chunk length');bin={offset:pos+8,length:size};}
 function imageSize(im){
  assetFail(!im.uri&&bin&&Number.isInteger(im.bufferView),'Textures must be embedded');
  const v=j.bufferViews?.[im.bufferView],start=bin.offset+(v?.byteOffset??0),len=v?.byteLength;
  assetFail(v?.buffer===0&&Number.isInteger(len)&&len>=12&&start>=bin.offset&&start+len<=bin.offset+bin.length,'Invalid image buffer');
  if(im.mimeType==='image/png'){assetFail(len>=24&&d.getUint32(start,false)===0x89504e47&&d.getUint32(start+4,false)===0x0d0a1a0a,'Invalid PNG');return [d.getUint32(start+16,false),d.getUint32(start+20,false)];}
  if(im.mimeType==='image/jpeg'){assetFail(d.getUint16(start,false)===0xffd8,'Invalid JPEG');let p=start+2;while(p+3<start+len){if(b[p++]!==255)continue;while(b[p]===255&&p<start+len)p++;const marker=b[p++];if(marker===0xd9||marker===0xda)break;if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;const l=d.getUint16(p,false);assetFail(l>=2&&p+l<=start+len,'Invalid JPEG segment');if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){assetFail(l>=7,'Invalid JPEG frame');return [d.getUint16(p+5,false),d.getUint16(p+3,false)];}p+=l;}}
  throw Error('Unsupported or unreadable image dimensions');
 }
 for(const im of j.images??[]){const size=imageSize(im);assetFail(size.every(v=>Number.isInteger(v)&&v>0),'Invalid texture dimensions');images.push(size);}
 return {bytes:b.length,triangles,primitives,materials:materialIds.size,meshes:j.meshes.length,textures:j.textures?.length??0,images,anchors:Object.fromEntries(HYDRO_ANCHORS.map(a=>[a,names.get(a)??0])),anchorTypes:Object.fromEntries(HYDRO_ANCHORS.map(a=>[a,j.nodes.find((n,i)=>seen.has(i)&&n.name===a)?.mesh!==undefined?'mesh':'node']))};
}
export function validateHydroAsset(report,tier,{requireTextures=false}={}){
 assetFail(Object.hasOwn(HYDRO_ASSET_BUDGETS,tier)&&['LOD0','LOD1','LOD2','collision'].includes(tier),'Unknown asset tier');
 const cap=HYDRO_ASSET_BUDGETS[tier];assetFail(Number.isSafeInteger(report.triangles)&&report.triangles>0&&report.triangles<=cap,'Triangle budget exceeded');
 assetFail(Number.isSafeInteger(report.primitives)&&report.primitives>0&&report.primitives<=HYDRO_ASSET_BUDGETS.maxPrimitives,'Primitive budget exceeded');
 assetFail(Number.isSafeInteger(report.materials)&&report.materials>=0&&report.materials<=HYDRO_ASSET_BUDGETS.maxMaterials,'Material budget exceeded');
 assetFail(Array.isArray(report.images)&&report.images.every(s=>Array.isArray(s)&&s.length===2&&s.every(n=>Number.isSafeInteger(n)&&n>0&&n<=HYDRO_ASSET_BUDGETS.maxTextureSide)),'Texture resolution exceeds 2K or unknown');
 if(tier==='LOD0'){assetFail(HYDRO_ANCHORS.every(a=>report.anchors?.[a]===1),'Missing or duplicate runtime anchor');assetFail(report.anchorTypes?.Cockpit_Display==='mesh','Cockpit_Display must be a mesh');}
 if(requireTextures&&tier!=='collision')assetFail(report.images.length>0,'No embedded texture maps');
 if(tier==='collision')assetFail(report.images.length===0&&report.primitives===1&&report.meshes===1,'Collision must be one untextured convex proxy');
 return true;
}
