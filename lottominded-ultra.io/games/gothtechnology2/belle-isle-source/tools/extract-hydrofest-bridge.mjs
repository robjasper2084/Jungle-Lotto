// Lossless display subset of the existing landmark asset. No remeshing,
// decimation, transforms, material baking or collision data changes.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const MACARTHUR_SOURCE_BLOB='8319c6e16be404ac8316754e4459d1f864532220';
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export function parseGlb(bytes){
 if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid glTF binary');
 let json,bin;
 for(let p=12;p<bytes.length;){const length=bytes.readUInt32LE(p),type=bytes.readUInt32LE(p+4),end=p+8+length;if(end>bytes.length)throw Error('Truncated glTF chunk');const body=bytes.subarray(p+8,end);if(type===0x4e4f534a)json=JSON.parse(body.toString('utf8'));if(type===0x004e4942)bin=body;p=end;}
 if(!json||!bin)throw Error('Missing glTF chunks');return {json,bin};
}
const clone=value=>structuredClone(value);
const identityMap=values=>new Map([...values].sort((a,b)=>a-b).map((value,i)=>[value,i]));
function textureInfos(value,visit){
 if(!value||typeof value!=='object')return;
 for(const [key,child] of Object.entries(value)){
  if(key.endsWith('Texture')&&child&&Number.isInteger(child.index))visit(child);
  else textureInfos(child,visit);
 }
}
export function extractMacArthurBridge(sourceBytes){
 const sourceBlob=createHash('sha1').update('blob '+sourceBytes.length+'\0').update(sourceBytes).digest('hex');
 if(sourceBlob!==MACARTHUR_SOURCE_BLOB)throw Error('MacArthur landmark source identity changed');
 const {json:source,bin}=parseGlb(sourceBytes),roots=source.scenes[source.scene??0].nodes;
 const selected=source.nodes.map((node,i)=>({node,i})).filter(({node})=>/^MacArthur[ _]/.test(node.name??''));
 if(selected.length!==5||selected.some(({node,i})=>!roots.includes(i)||node.children?.length||node.skin!==undefined))throw Error('Unexpected MacArthur hierarchy');
 const meshes=identityMap(new Set(selected.map(({node})=>node.mesh))),materials=new Set(),accessors=new Set();
 for(const id of meshes.keys())for(const primitive of source.meshes[id].primitives){
  if(primitive.extensions||primitive.targets)throw Error('Unexpected compressed or animated bridge geometry');
  Object.values(primitive.attributes).forEach(id=>accessors.add(id));
  if(primitive.indices!==undefined)accessors.add(primitive.indices);
  if(primitive.material!==undefined)materials.add(primitive.material);
 }
 const materialMap=identityMap(materials),accessorMap=identityMap(accessors),textures=new Set();
 for(const id of materials)textureInfos(source.materials[id],info=>textures.add(info.index));
 const textureMap=identityMap(textures),images=new Set(),samplers=new Set();
 for(const id of textures){const texture=source.textures[id];if(texture.extensions)throw Error('Unexpected bridge texture extension');if(texture.source!==undefined)images.add(texture.source);if(texture.sampler!==undefined)samplers.add(texture.sampler);}
 const imageMap=identityMap(images),samplerMap=identityMap(samplers),views=new Set();
 for(const id of accessors){const a=source.accessors[id];if(a.bufferView!==undefined)views.add(a.bufferView);if(a.sparse){views.add(a.sparse.indices.bufferView);views.add(a.sparse.values.bufferView);}}
 for(const id of images){const image=source.images[id];if(image.uri||image.bufferView===undefined)throw Error('Expected self-contained bridge imagery');views.add(image.bufferView);}
 const viewMap=identityMap(views),parts=[],bufferViews=[];let byteLength=0;
 for(const id of viewMap.keys()){
  const view=source.bufferViews[id];if(view.buffer!==0)throw Error('Unexpected external bridge buffer');
  const padding=(4-byteLength%4)%4;if(padding){parts.push(Buffer.alloc(padding));byteLength+=padding;}
  const bytes=bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);
  if(bytes.length!==view.byteLength)throw Error('Truncated bridge buffer');
  bufferViews.push({...clone(view),buffer:0,byteOffset:byteLength});parts.push(bytes);byteLength+=bytes.length;
 }
 const output={asset:{...clone(source.asset),generator:'Hydrofest lossless MacArthur subset'},scene:0,
  scenes:[{name:'Original MacArthur Bridge',nodes:selected.map((_,i)=>i)}],
  nodes:selected.map(({node})=>({...clone(node),mesh:meshes.get(node.mesh)})),
  meshes:[...meshes.keys()].map(id=>{const mesh=clone(source.meshes[id]);for(const p of mesh.primitives){p.attributes=Object.fromEntries(Object.entries(p.attributes).map(([key,id])=>[key,accessorMap.get(id)]));if(p.indices!==undefined)p.indices=accessorMap.get(p.indices);if(p.material!==undefined)p.material=materialMap.get(p.material);}return mesh;}),
  materials:[...materialMap.keys()].map(id=>{const material=clone(source.materials[id]);textureInfos(material,info=>{info.index=textureMap.get(info.index);});return material;}),
  accessors:[...accessorMap.keys()].map(id=>{const a=clone(source.accessors[id]);if(a.bufferView!==undefined)a.bufferView=viewMap.get(a.bufferView);if(a.sparse){a.sparse.indices.bufferView=viewMap.get(a.sparse.indices.bufferView);a.sparse.values.bufferView=viewMap.get(a.sparse.values.bufferView);}return a;}),
  bufferViews,buffers:[{byteLength}],
  textures:[...textureMap.keys()].map(id=>{const t=clone(source.textures[id]);if(t.source!==undefined)t.source=imageMap.get(t.source);if(t.sampler!==undefined)t.sampler=samplerMap.get(t.sampler);return t;}),
  images:[...imageMap.keys()].map(id=>({...clone(source.images[id]),bufferView:viewMap.get(source.images[id].bufferView)})),
  samplers:[...samplerMap.keys()].map(id=>clone(source.samplers[id]))
 };
 const jsonBytes=Buffer.from(JSON.stringify(output)),jsonPadding=Buffer.alloc((4-jsonBytes.length%4)%4,0x20),binPadding=Buffer.alloc((4-byteLength%4)%4),binary=Buffer.concat([...parts,binPadding]);
 const head=Buffer.alloc(20),binHead=Buffer.alloc(8),length=20+jsonBytes.length+jsonPadding.length+8+binary.length;
 head.writeUInt32LE(0x46546c67,0);head.writeUInt32LE(2,4);head.writeUInt32LE(length,8);head.writeUInt32LE(jsonBytes.length+jsonPadding.length,12);head.writeUInt32LE(0x4e4f534a,16);binHead.writeUInt32LE(binary.length,0);binHead.writeUInt32LE(0x004e4942,4);
 const glb=Buffer.concat([head,jsonBytes,jsonPadding,binHead,binary]),triangles=output.meshes.reduce((n,m)=>n+m.primitives.reduce((v,p)=>v+output.accessors[p.indices??p.attributes.POSITION].count/3,0),0);
 const manifest={version:1,purpose:'Display-only lossless subset; original bridge geometry and world coordinates',source:{file:'../../public/belle/landmarks.glb',gitBlob:sourceBlob,sha256:sha256(sourceBytes),bytes:sourceBytes.length},asset:{file:'macarthur-bridge.glb',sha256:sha256(glb),bytes:glb.length,meshes:output.meshes.length,triangles},nodes:selected.map(({node,i})=>({sourceNode:i,name:node.name}))};
 return {glb,manifest};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const base=dirname(fileURLToPath(import.meta.url)),source=resolve(process.argv[2]??resolve(base,'../game/public/belle/landmarks.glb')),out=resolve(process.argv[3]??resolve(base,'../game/dev-assets/hydrofest'));
 const {glb,manifest}=extractMacArthurBridge(await readFile(source));await mkdir(out,{recursive:true});await writeFile(resolve(out,'macarthur-bridge.glb'),glb);await writeFile(resolve(out,'macarthur-bridge-manifest.json'),JSON.stringify(manifest,null,2)+'\n');console.log(JSON.stringify(manifest.asset));
}
