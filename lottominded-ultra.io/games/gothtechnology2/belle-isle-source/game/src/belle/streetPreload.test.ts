import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {decodeStreetTiles,streetGeometry,type StreetSource} from './streetGeometry.ts';
import {stageStreetDetails} from './streetPreload.ts';

const meta=readFileSync(new URL('../../public/belle/street-details.json',import.meta.url),'utf8');
const binary=readFileSync(new URL('../../public/belle/street-details.bin',import.meta.url));
const data=new Float32Array(binary.buffer,binary.byteOffset,binary.byteLength/4);
const input={...JSON.parse(meta),data};
const tick=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

test('full road worker transfers exact ordered positions, normals, indices, materials and bounds',async t=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'self');
 t.after(()=>{if(old)Object.defineProperty(globalThis,'self',old);else Reflect.deleteProperty(globalThis,'self');});
 const messages:ReturnType<typeof decodeStreetTiles>[]=[];
 const scope={onmessage:undefined as undefined|((event:{data:StreetSource})=>void),
  postMessage(value:ReturnType<typeof decodeStreetTiles>,options:StructuredSerializeOptions){
   messages.push(structuredClone(value,options));
   for(const tile of value.tiles)for(const array of [tile.p,tile.n,tile.indices])assert.equal(array.byteLength,0);
  }};
 Object.defineProperty(globalThis,'self',{configurable:true,value:scope});
 await import('./streetGeometry.worker.ts');
 scope.onmessage!({data:input});
 assert.equal(messages.length,1);
 const result=messages[0];
 assert.equal(result.count,46034);assert.equal(result.tiles.length,429);
 assert.deepEqual(result,decodeStreetTiles(input));
 for(const tile of result.tiles){
  const geometry=streetGeometry(tile),bounds=geometry.boundingSphere!.clone();
  assert.equal(geometry.attributes.position.array,tile.p);
  assert.equal(geometry.attributes.normal.array,tile.n);
  assert.equal(geometry.index!.array,tile.indices);
  geometry.computeBoundingSphere();
  assert.deepEqual(geometry.boundingSphere,bounds);
 }
});

test('street staging uses a completed job once, retries a failed fetch and never waits for a slow or blocked worker',async t=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'Worker');
 t.after(()=>{if(old)Object.defineProperty(globalThis,'Worker',old);else Reflect.deleteProperty(globalThis,'Worker');});
 let mode='done',stopped=0,fetches=0;
 let sent:ReturnType<typeof decodeStreetTiles>|undefined;
 class WorkerFixture{
  constructor(){if(mode==='blocked')throw Error('worker unavailable');}
  onmessage?:(event:{data:ReturnType<typeof decodeStreetTiles>})=>void;
  postMessage(source:StreetSource){if(mode==='done')this.onmessage!({data:sent=decodeStreetTiles(source)});}
  terminate(){stopped++;}
 }
 Object.defineProperty(globalThis,'Worker',{configurable:true,value:WorkerFixture});
 const small=data.slice(0,input.stride*12);
 t.mock.method(globalThis,'fetch',async (url:string)=>{
  fetches++;
  if(mode==='retry'&&fetches===1)return new Response(null,{status:503});
  return new Response(url.endsWith('.json')?meta:small.buffer);
 });
 for(mode of ['done','slow','blocked','retry','disabled']){
  fetches=stopped=0;
  const take=stageStreetDetails(mode!=='disabled');
  await tick();
  if(mode==='disabled')assert.equal(fetches,0);
  const {plan,geometry}=await take();
  assert.equal(fetches,mode==='retry'?3:2);
  if(mode==='slow'||mode==='done')assert(stopped>0);
  if(mode==='done')assert.equal(geometry,sent);
  else assert.notEqual(geometry,sent);
  assert.deepEqual(geometry,decodeStreetTiles({...input,data:small}));
  assert.deepEqual(plan,{...JSON.parse(meta),boxes:[]});
 }
});
