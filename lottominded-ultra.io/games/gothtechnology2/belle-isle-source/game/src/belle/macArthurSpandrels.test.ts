import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {addMacArthurSpandrels} from './macArthurSpandrels.ts';
import {cullMacArthurSpans} from './macArthurSpanCulling.ts';

test('bridge arches preserve every vertex bit, triangle and original picking face',()=>{
 const bridge=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8')).bridge;
 const root=new T.Group();addMacArthurSpandrels(root,bridge);
 const mesh=root.children[0] as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>,source=mesh.geometry;
 const p=source.getAttribute('position'),a=new T.Vector3().fromBufferAttribute(p,0);
 const b=new T.Vector3().fromBufferAttribute(p,1),c=new T.Vector3().fromBufferAttribute(p,2);
 const midpoint=a.clone().add(b).add(c).multiplyScalar(1/3);
 const normal=new T.Triangle(a,b,c).getNormal(new T.Vector3());
 const ray=new T.Raycaster(midpoint.clone().addScaledVector(normal,.02),normal.clone().negate(),0,.1);
 const before=ray.intersectObject(mesh,false);assert(before.length>0);
 cullMacArthurSpans(root);
 const display=mesh.geometry,index=display.getIndex()!;
 assert.notEqual(source,display);assert.equal(index.count,p.count);assert(display.attributes.position.count<p.count);
 for(const attr of Object.keys(source.attributes)){
  const input=source.getAttribute(attr) as T.BufferAttribute,packed=display.getAttribute(attr) as T.BufferAttribute;
  const original=new Uint32Array(input.array.buffer,input.array.byteOffset,input.array.length);
  const compact=new Uint32Array(packed.array.buffer,packed.array.byteOffset,packed.array.length);
  const expanded=new Uint32Array(original.length);
  for(let i=0;i<index.count;i++){
   const at=index.getX(i)*input.itemSize;
   expanded.set(compact.subarray(at,at+input.itemSize),i*input.itemSize);
  }
  assert.deepEqual(expanded,original,attr);
 }
 assert.deepEqual(ray.intersectObject(mesh,false),before);
 assert.deepEqual(display.boundingSphere,source.boundingSphere);
});
