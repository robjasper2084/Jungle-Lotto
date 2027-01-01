import type {PackedSphere} from './pilotBounds.ts';
import {blockSize,sphereCode} from './jeffersonSphereCode.ts';

// Optional, synchronous first-pose acceleration only for the two Jefferson rigs.
// Wasm copies one block at a time. No references to a mesh or rig survive a call.
function createKernel(){
 const bytes=Uint8Array.from(atob(sphereCode),c=>c.charCodeAt(0));
 const api=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
 const {buffer}=api.memory as WebAssembly.Memory;
 return {
  sphere:new Float64Array(buffer,Number(api.sphere),4),
  bind:new Float64Array(buffer,Number(api.bind),16),
  inverse:new Float64Array(buffer,Number(api.inverse),16),
  palette:new Float64Array(buffer,Number(api.palette),256*16),
  positions:new Float32Array(buffer,Number(api.positions),blockSize*3),
  indices:new Uint8Array(buffer,Number(api.indices),blockSize*4),
  weights:new Float32Array(buffer,Number(api.weights),blockSize*4),
  extend:api.extend as (count:number,bones:number)=>number
 };
}
let kernel:ReturnType<typeof createKernel>|null|undefined;
export const walkerSphere:PackedSphere=(vertices,indices,weights,matrices,bones,bind,inverse,sphere)=>{
 const count=vertices.length/3;
 if(kernel===null||typeof WebAssembly==='undefined'||!Number.isInteger(count)||!count||
    indices.length!==4*count||weights.length!==4*count||bones>256)return false;
 try{
  if(!kernel){
   if(new Uint8Array(new Uint16Array([1]).buffer)[0]!==1)return false;
   kernel=createKernel();
  }
  kernel.bind.set(bind.elements);kernel.inverse.set(inverse.elements);
  for(let i=0;i<bones;i++)kernel.palette.set(matrices[i].elements,16*i);
  kernel.sphere[3]=-1;
  for(let start=0;start<count;start+=blockSize){
   const end=Math.min(start+blockSize,count);
   kernel.positions.set(vertices.subarray(3*start,3*end));
   kernel.indices.set(indices.subarray(4*start,4*end));
   kernel.weights.set(weights.subarray(4*start,4*end));
   if(!kernel.extend(end-start,bones))return false;
  }
  if(!kernel.sphere.every(Number.isFinite))return false;
  sphere.center.fromArray(kernel.sphere);sphere.radius=kernel.sphere[3];
  return true;
 }catch{
  // CSP and unsupported Wasm implementations must retain the scalar path.
  kernel=null;return false;
 }
};
