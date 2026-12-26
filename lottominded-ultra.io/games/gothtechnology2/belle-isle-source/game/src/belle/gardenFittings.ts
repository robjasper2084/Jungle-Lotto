import * as T from 'three';
import type {GroundRange} from './groundDrawRange.ts';

type Fitting={matrix:T.Matrix4;bench:boolean};
type Part=T.Mesh<T.BufferGeometry,T.Material>;

/** Match the original group/child traversal, transforming the original
 * float32 model through both full-precision matrices before rounding. */
export function mergeGardenFittings(lamp:T.Group,bench:T.Group,fittings:Fitting[]){
 const groups=new Map<T.Material,{parts:{model:Part;parent:T.Matrix4}[];vertices:number;elements:number}>();
 function append(template:T.Group,parent:T.Matrix4){
  for(const model of template.children as Part[]){
   const m=model.material,g=model.geometry;
   let group=groups.get(m);
   if(!group){group={parts:[],vertices:0,elements:0};groups.set(m,group);}
   group.parts.push({model,parent});
   group.vertices+=g.attributes.position.count;
   group.elements+=g.index!.count;
  }
 }
 for(const fitting of fittings){
  append(lamp,fitting.matrix);
  if(fitting.bench)append(bench,fitting.matrix);
 }
 const result=new Map<T.Material,{geometry:T.BufferGeometry;ranges:GroundRange[]}>();
 const world=new T.Matrix4(),normalMatrix=new T.Matrix3(),v=new T.Vector3();
 for(const [m,{parts,vertices,elements}] of groups){
  const p=new Float32Array(vertices*3),n=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
  const indices=vertices>65535?new Uint32Array(elements):new Uint16Array(elements);
  let vertex=0,element=0;
  const ranges:GroundRange[]=[],bounds=new T.Box3();
  for(let i=0;i<parts.length;i++){
   const {model,parent}=parts[i];
   world.multiplyMatrices(parent,model.matrix);normalMatrix.getNormalMatrix(world);
   const {position,normal,uv:coords}=model.geometry.attributes,index=model.geometry.index!;
   for(let j=0;j<position.count;j++){
    const offset=(vertex+j)*3;
    v.fromBufferAttribute(position,j).applyMatrix4(world).toArray(p,offset);
    bounds.expandByPoint(v.fromArray(p,offset));
    v.fromBufferAttribute(normal,j).applyNormalMatrix(normalMatrix).toArray(n,offset);
   }
   uv.set(coords.array,vertex*2);
   for(let j=0;j<index.count;j++)indices[element++]=vertex+index.getX(j);
   vertex+=position.count;
   // Only cut between whole placements. Preserve all intervening indices
   // and use the exact rounded vertex positions for camera and shadow bounds.
   if(parts[i+1]?.parent!==parent){
    const {min,max}=bounds;
    ranges.push([element,min.x,min.y,min.z,max.x,max.y,max.z]);bounds.makeEmpty();
   }
  }
  const geometry=new T.BufferGeometry();
  geometry.setIndex(new T.BufferAttribute(indices,1));
  geometry.setAttribute('position',new T.BufferAttribute(p,3));
  geometry.setAttribute('normal',new T.BufferAttribute(n,3));
  geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
  result.set(m,{geometry,ranges});
 }
 return result;
}
