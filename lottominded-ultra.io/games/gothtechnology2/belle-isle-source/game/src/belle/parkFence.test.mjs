import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import {addParkFacilities} from './parkFacilities.ts';

const map=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));

// Oracle from the non-indexed mesh. Compare Float32 bit patterns, not a
// geometric tolerance, so endpoint order, seams and both zero signs matter.
function panels(fences){
 const tiles=new Map();
 for(const f of fences){
  if(f.style==='iron'||f.style==='stone')continue;
  const length=Math.hypot(f.b[0]-f.a[0],f.b[1]-f.a[1]);
  const lerp=t=>f.a.map((v,i)=>T.MathUtils.lerp(v,f.b[i],t));
  const key=lerp(.5).map(x=>Math.floor(x/96)).join(',');
  const line=tiles.get(key)??[];
  const count=Math.ceil(length/.35),step=length/count;
  for(let j=0;j<count;j++){
   const p=lerp(j/count),q=lerp(Math.min(1,(j+1)/count));
   for(let y=.18;y<f.height-.12;y+=.35){
    const top=Math.min(f.height,y+step);
    line.push(p[0],2+y,p[1],q[0],2+top,q[1],p[0],2+top,p[1],q[0],2+y,q[1]);
   }
  }
  if(line.length)tiles.set(key,line);
 }
 return Array.from(tiles.values(),line=>new Float32Array(line));
}

function compare(fences,multiDraw){
 const scene=new T.Scene(),reference=panels(fences);
 const data={...map,facilities:{...map.facilities,sites:[],gates:[],fences}};
 addParkFacilities(scene,data,multiDraw);
 const meshes=scene.children.filter(o=>o.name==='Mapped chain-link fence');
 assert.equal(meshes.length,reference.length);
 let before=0,after=0;
 // Tiles can also be introduced by metal posts before their first line.
 const bytes=values=>Buffer.from(values.buffer,values.byteOffset,values.byteLength);
 for(const mesh of meshes){
  const geometry=mesh.geometry,positions=geometry.getAttribute('position'),index=geometry.index;
  assert.ok(mesh.isLineSegments&&mesh.material.isLineBasicMaterial&&index);
  const unpacked=geometry.toNonIndexed().getAttribute('position').array;
  const original=reference.findIndex(line=>bytes(line).equals(bytes(unpacked)));
  assert.notEqual(original,-1,'line endpoints or segment order changed');
  const [flat]=reference.splice(original,1);
  const expected=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(flat,3));
  geometry.computeBoundingSphere();expected.computeBoundingSphere();
  assert.deepEqual(geometry.boundingSphere,expected.boundingSphere);
  before+=flat.byteLength;
  after+=positions.array.byteLength+index.array.byteLength;
 }
 assert.equal(reference.length,0);
 return {before,after,meshes};
}

test('full-map indexed chain-link preserves every line, tile bound and order with fewer uploaded bytes',()=>{
 for(const multiDraw of [false,true]){
  const result=compare(map.facilities.fences,multiDraw);
  assert.ok(result.before>0&&result.after<result.before);
 }
});

test('a new fence resets its column and a short or empty run cannot connect to the previous fence',()=>{
 const make=(id,x,z,width,height)=>({id,a:[x,z],b:[x+width,z],height,style:'wire'});
 const edges=[make('zero',2,4,0,2),make('one',4,4,.08,.4),make('low',1,2,1,.1),make('reverse',20,8,-2.15,2.31)];
 compare(edges,false);
 const {meshes}=compare([make('wide',5,6,6,700)],false);
 assert.ok(meshes[0].geometry.index.array instanceof Uint32Array);
});
