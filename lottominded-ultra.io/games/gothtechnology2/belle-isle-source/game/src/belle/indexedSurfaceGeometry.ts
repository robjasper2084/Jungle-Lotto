import * as T from 'three';

/** Compact exact position, normal and UV tuples in original triangle order. */
export function indexedSurfaceGeometry(points:ArrayLike<number>,directions:ArrayLike<number>,texcoords:ArrayLike<number>){
 const positions=Float32Array.from(points),normals=Float32Array.from(directions),uv=Float32Array.from(texcoords);
 const positionBits=new Uint32Array(positions.buffer),normalBits=new Uint32Array(normals.buffer),uvBits=new Uint32Array(uv.buffer);
 const corners=positions.length/3;
 const index=corners<65535?new Uint16Array(corners):new Uint32Array(corners);
 const buckets=new Int32Array(2**Math.ceil(Math.log2(Math.max(1,corners)))).fill(-1);
 const next=new Int32Array(corners);
 let unique=0;
 for(let corner=0;corner<corners;corner++){
  const p=corner*3,t=corner*2;
  // Position selects a bucket. Compare every stored bit so hard edges, UV
  // seams and even signed zero survive the transformation to indexed drawing.
  const hash=Math.imul(positionBits[p],31)^positionBits[p+2];
  const bucket=(hash^(hash>>>16))&(buckets.length-1);
  let vertex=buckets[bucket];
  while(vertex!==-1){
   const q=vertex*3,u=vertex*2;
   if(positionBits[p]===positionBits[q]&&positionBits[p+1]===positionBits[q+1]&&positionBits[p+2]===positionBits[q+2]&&
      normalBits[p]===normalBits[q]&&normalBits[p+1]===normalBits[q+1]&&normalBits[p+2]===normalBits[q+2]&&
      uvBits[t]===uvBits[u]&&uvBits[t+1]===uvBits[u+1])break;
   vertex=next[vertex];
  }
  if(vertex===-1){
   vertex=unique++;
   next[vertex]=buckets[bucket];
   buckets[bucket]=vertex;
   positions.copyWithin(vertex*3,p,p+3);
   normals.copyWithin(vertex*3,p,p+3);
   uv.copyWithin(vertex*2,t,t+2);
  }
  index[corner]=vertex;
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(positions.slice(0,unique*3),3));
 geometry.setAttribute('normal',new T.BufferAttribute(normals.slice(0,unique*3),3));
 geometry.setAttribute('uv',new T.BufferAttribute(uv.slice(0,unique*2),2));
 geometry.setIndex(new T.BufferAttribute(index,1));
 geometry.computeBoundingBox();
 geometry.computeBoundingSphere();
 return geometry;
}
