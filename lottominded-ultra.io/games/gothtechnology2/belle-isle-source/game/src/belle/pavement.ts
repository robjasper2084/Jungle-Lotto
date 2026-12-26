import * as T from 'three';
import {stageStartupBytes} from './startupAssets.ts';
import {limitGroundDrawRange,type GroundRange} from './groundDrawRange.ts';
import type {RoadContactSurface} from './roadContactSurface.ts';
export type PavementPart={kind:string;offset:number;vertices:number;indices:number[];ranges?:GroundRange[]};

/** Keep joined asphalt inputs in the same packed format as the other road meshes. */
export function createPavementGeometry(buffer:ArrayBuffer,part:PavementPart,stride:number){
 const array=new Float32Array(buffer,part.offset,part.vertices*stride),g=new T.BufferGeometry();
 if(part.kind==='asphalt'){
  // Copy component bits, including signed zero, without recomputing normals.
  // All three attributes are separate so the interleaved data is not also uploaded.
  const source=new Uint32Array(array.buffer,array.byteOffset,array.length);
  for(const [name,size,offset] of [['position',3,0],['normal',3,3],['uv',2,6]] as const){
   const values=new Float32Array(part.vertices*size),bits=new Uint32Array(values.buffer);
   for(let vertex=0;vertex<part.vertices;vertex++)for(let component=0;component<size;component++)
    bits[vertex*size+component]=source[vertex*stride+offset+component];
   g.setAttribute(name,new T.BufferAttribute(values,size));
  }
 }else{
  const data=new T.InterleavedBuffer(array,stride);
  g.setAttribute('position',new T.InterleavedBufferAttribute(data,3,0));
  g.setAttribute('normal',new T.InterleavedBufferAttribute(data,3,3));
  g.setAttribute('uv',new T.InterleavedBufferAttribute(data,2,6));
 }
 g.setIndex(part.indices);g.computeBoundingSphere();return g;
}

export function stagePavement(enabled:boolean){
 return {meta:stageStartupBytes('./belle/pavement.json',enabled),binary:stageStartupBytes('./belle/pavement.bin',enabled)};
}

export async function addPavement(scene:T.Scene,materials:Record<string,T.Material>,roadContact:RoadContactSurface,take=stagePavement(false)){
 const [meta,buffer]=await Promise.all([take.meta().then(bytes=>JSON.parse(new TextDecoder().decode(bytes))),take.binary()]);
 for(const part of meta.groups){
  if(!part.vertices)continue;
  const g=createPavementGeometry(buffer,part,meta.stride);
  roadContact.add(g);
  const mesh=new T.Mesh(g,materials[part.kind]);mesh.name='Joined island pavement · '+part.kind;
  mesh.receiveShadow=true;limitGroundDrawRange(mesh,part.ranges);scene.add(mesh);
 }
 return {triangles:meta.triangles,bytes:meta.bytes};
}
