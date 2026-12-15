import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export type RockReviewPrototype={geometry:T.BufferGeometry;material:T.MeshStandardMaterial};
export const REVIEW_ROCK_TRIANGLES=600;
import {REVIEW_ROCK_FILES} from './polyhavenRockReviewFiles.ts';
export {REVIEW_ROCK_FILES} from './polyhavenRockReviewFiles.ts';

/** Normalize only the visual geometry to the existing collider/placement
 * envelope. No new obstacles, coordinates or collision surfaces. */
export function fitRockReviewGeometry(geometry:T.BufferGeometry){
 const g=geometry.clone(),position=g.getAttribute('position');
 if(!position||!g.getAttribute('uv')||!g.getAttribute('normal'))throw Error('Rock preview missing UV or normal');
 const tris=(g.index?.count??position.count)/3;
 if(!Number.isInteger(tris)||tris<1||tris>REVIEW_ROCK_TRIANGLES)throw Error('Rock preview triangle budget');
 g.computeBoundingBox();const box=g.boundingBox!;
 const cx=(box.min.x+box.max.x)/2,cz=(box.min.z+box.max.z)/2,h=box.max.y-box.min.y;
 let r=0;for(let i=0;i<position.count;i++)r=Math.max(r,Math.hypot(position.getX(i)-cx,position.getZ(i)-cz));
 if(!Number.isFinite(h)||!Number.isFinite(r)||h<=0||r<=0)throw Error('Rock preview bounds');
 // Bury the irregular base slightly while keeping the highest visible
 // vertex aligned with the existing collider's top.
 const embed=.10;
 g.translate(-cx,-box.min.y,-cz);g.scale(.78/r,(.98+embed)/h,.78/r);g.translate(0,-.32-embed,0);
 g.computeBoundingBox();g.computeBoundingSphere();return g;
}

// Compare the complete embedded images, including any unaligned tail. This
// only determines texture sharing. No asset authenticity check depends on it.
export function equalRockImage(a:ArrayBuffer,b:ArrayBuffer){
 if(a.byteLength!==b.byteLength)return false;
 const words=Math.floor(a.byteLength/4);
 const left=new Uint32Array(a,0,words),right=new Uint32Array(b,0,words);
 for(let i=0;i<words;i++)if(left[i]!==right[i])return false;
 const endA=new Uint8Array(a,words*4),endB=new Uint8Array(b,words*4);
 for(let i=0;i<endA.length;i++)if(endA[i]!==endB[i])return false;
 return true;
}
export async function loadRockReview():Promise<RockReviewPrototype[]>{
 const loader=new GLTFLoader();
 // Both moss shapes use the same embedded maps. Share their decoded image
 // sources and GPU allocations while leaving each material's texture state
 // independent. Key by bytes and sampling state, never by the asset's name.
 const textures=new Map<string,{bytes:ArrayBuffer;source:Promise<T.Texture>}[]>();
 loader.register(parser=>({
  name:'BELLE_shared_rock_texture_sources',
  loadTexture(index){
   const definition=parser.json.textures?.[index];
   const image=parser.json.images?.[definition?.source];
   if(!Number.isInteger(image?.bufferView)||image.uri||definition.extensions)return null;
   const sampler=parser.json.samplers?.[definition.sampler];
   return parser.getDependency('bufferView',image.bufferView).then(async (bytes:ArrayBuffer)=>{
    const key=JSON.stringify([image.mimeType,sampler,bytes.byteLength]);
    const bucket=textures.get(key)??[];
    const existing=bucket.find(item=>equalRockImage(bytes,item.bytes));
    if(!existing){
     const source=parser.loadTexture(index);
     bucket.push({bytes,source});textures.set(key,bucket);
     return source;
    }
    const shared=(await existing.source)?.clone();
    if(!shared)return parser.loadTexture(index);
    parser.associations.set(shared,{textures:index});
    return shared;
   });
  }
 }));
 const prototypes=await Promise.all(REVIEW_ROCK_FILES.map(async file=>{
  const {scene}=await loader.loadAsync('./belle/polyhaven-review/'+file);
  scene.updateMatrixWorld(true);
  const meshes:T.Mesh[]=[];scene.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o);});
  if(meshes.length!==1)throw Error('Expected single rock prototype: '+file);
  const mesh=meshes[0],material=mesh.material;
  if(!(material instanceof T.MeshStandardMaterial)||!material.map||!material.normalMap||!material.roughnessMap)throw Error('Incomplete PBR maps: '+file);
  const transformed=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  const geometry=fitRockReviewGeometry(transformed);transformed.dispose();
  return {geometry,material};
 }));
 document.documentElement.dataset.polyhavenRockReview='loaded';
 textures.clear();
 return prototypes;
}
