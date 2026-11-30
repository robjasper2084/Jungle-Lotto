import type {GLTFLoaderPlugin,GLTFParser} from 'three/addons/loaders/GLTFLoader.js';

/** Only the original flat, embedded-image waterfront asset uses this boundary.
 * Every dependency must already be reachable from its one original scene. */
function waterfrontPreparation(json:any):number[]|null{
 const {nodes,meshes,materials,textures,images,scenes}=json;
 if(json.asset?.version!=='2.0'||!Array.isArray(nodes)||!nodes.length||!Array.isArray(meshes)||
   !Array.isArray(materials)||!materials.length||!Array.isArray(textures)||!textures.length||
   !Array.isArray(images)||!Array.isArray(scenes)||scenes.length!==1||(json.scene??0)!==0||
   json.animations?.length||json.skins?.length||json.cameras?.length)return null;
 if((json.extensionsUsed??[]).some((name:string)=>name!=='KHR_materials_emissive_strength'))return null;
 const originalNodes=scenes[0]?.nodes;
 if(!Array.isArray(originalNodes)||originalNodes.length!==nodes.length||meshes.length!==nodes.length||
   originalNodes.some((n:number,i:number)=>n!==i))return null;
 const usedMaterials=new Set<number>(),usedTextures=new Set<number>(),plain:number[]=[];
 const materialTextures=materials.map((material:any)=>{
  if(!material||material.alphaMode&&material.alphaMode!=='OPAQUE'||
    Object.keys(material.extensions??{}).some(name=>name!=='KHR_materials_emissive_strength'))return null;
  const refs=[material.pbrMetallicRoughness?.baseColorTexture,material.pbrMetallicRoughness?.metallicRoughnessTexture,
   material.normalTexture,material.occlusionTexture,material.emissiveTexture].filter(Boolean);
  if(refs.some(info=>!Number.isSafeInteger(info.index)||info.index<0||info.index>=textures.length||info.extensions))return null;
  return refs.map(info=>info.index as number);
 });
 if(materialTextures.some(refs=>refs===null))return null;
 for(let i=0;i<nodes.length;i++){
  const node=nodes[i],mesh=meshes[i];
  if(node?.mesh!==i||typeof node.name!=='string'||!/^Waterfront_\d/.test(node.name)||node.name!==mesh?.name||
    node.children?.length||node.skin!==undefined||node.camera!==undefined||node.extensions||node.weights||
    !Array.isArray(mesh.primitives)||!mesh.primitives.length||mesh.extensions||mesh.weights)return null;
  let textureFree=true;
  for(const primitive of mesh.primitives){
   if(primitive.extensions||primitive.targets||(primitive.mode??4)!==4||!Number.isSafeInteger(primitive.material)||
     primitive.material<0||primitive.material>=materials.length)return null;
   usedMaterials.add(primitive.material);
   for(const index of materialTextures[primitive.material]!){usedTextures.add(index);textureFree=false;}
  }
  if(textureFree)plain.push(i);
 }
 if(usedMaterials.size!==materials.length||usedTextures.size!==textures.length||!plain.length)return null;
 for(const texture of textures){
  const image=images[texture.source];
  if(texture.extensions||!Number.isSafeInteger(texture.source)||!image||image.uri!==undefined||
    !Number.isSafeInteger(image.bufferView)||!json.bufferViews?.[image.bufferView]||
    !['image/jpeg','image/png'].includes(image.mimeType))return null;
 }
 return plain;
}

/** GLTFLoader allocates textured materials after asynchronous image completion.
 * Native opaque sorting then uses those material IDs. Finish the original
 * texture-free nodes while the same original images load concurrently. Normal
 * scene construction subsequently creates the textured materials in source
 * request order, independent of which JPEG finished first.
 *
 * Nodes (not bare meshes) are prepared so GLTFLoader retains its original name
 * reservation, associations and cached objects. No material, geometry, callback,
 * renderer sort, draw row or scene property is replaced or rewritten. */
export function waterfrontMaterialReadiness(parser:GLTFParser):GLTFLoaderPlugin{
 return {name:'BELLE_waterfront_material_readiness',beforeRoot(){
  const source=parser.json,plain=waterfrontPreparation(source);
  if(!plain)return null;
  const structure=JSON.stringify(source),getDependency=parser.getDependency,getDependencies=parser.getDependencies;
  const pending=plain.map(index=>parser.getDependency('node',index));
  pending.push(parser.getDependencies('texture'));
  return Promise.all(pending).then(()=>{
   if(parser.json!==source||JSON.stringify(source)!==structure||parser.getDependency!==getDependency||parser.getDependencies!==getDependencies)
    throw Error('Waterfront source or dependency owner changed during material preparation');
  });
 }};
}
