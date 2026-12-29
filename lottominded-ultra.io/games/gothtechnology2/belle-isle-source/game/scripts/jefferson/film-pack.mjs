import {MeshoptEncoder as encoder,MeshoptDecoder as decoder} from 'meshoptimizer';
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {gzipSync as gzip} from 'node:zlib';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const [work,out]=process.argv.slice(2);
const header=JSON.parse(read(join(work,'film.json'),'utf8'));
const block=read(join(work,'mesh.bin'));
await Promise.all([encoder.ready,decoder.ready]);
let offset=0;
const parts=[];
const fleet=new Map();
const paint=new Set(header.materials.flatMap(({name},i)=>name.startsWith('Fleetwood')?[i]:[]));
const cars=new Set(header.nodes.filter(n=>n.group===11).map(n=>n.mesh));
for(const mesh of header.meshes){
 const {n,ni,stride}=mesh,iw=n>65535?4:2;
 const points=block.subarray(offset,offset+=n*stride);
 const faces=Uint8Array.from(block.subarray(offset,offset+=ni*iw));
 const original=Buffer.from(faces.buffer);
 // Painted cars share all vertex bytes except the paint finish and all
 // directed triangles. Check that identity before emitting a material remap.
 const id=header.meshes.indexOf(mesh);
 if(cars.has(id)){
  const base=Buffer.from(points);
  let color;
  for(let j=15;j<base.length;j+=stride)if(paint.has(base[j])){
   assert(color===undefined||color===base[j]);
   color=base[j];
   base[j]=255;
  }
  if(color!==undefined){
   const key=[n,ni,stride].join('-');
   const src=fleet.get(key);
   if(src&&base.equals(src.base)&&original.equals(src.faces)){
    mesh.copy=[src.id,src.color,color];mesh.vb=0;mesh.ib=0;
    console.log('shared',id,mesh.copy);
    continue;
   }
   fleet.set(key,{id,color,base,faces:original});
  }
 }
 const vb=encoder.encodeVertexBufferLevel(points,n,stride,3,0);
 const ib=encoder.encodeIndexBuffer(faces,ni,iw);
 const check=Buffer.alloc(n*stride),tri=Buffer.alloc(ni*iw);
 decoder.decodeVertexBuffer(check,n,stride,vb);
 decoder.decodeIndexBuffer(tri,ni,iw,ib);
 assert.deepEqual(check,points);
 for(let i=0;i<ni*iw;i+=3*iw){
  const a=original.readUIntLE(i,iw),b=original.readUIntLE(i+iw,iw),c=original.readUIntLE(i+iw*2,iw);
  const x=tri.readUIntLE(i,iw),y=tri.readUIntLE(i+iw,iw),z=tri.readUIntLE(i+iw*2,iw);
  assert(a<n&&b<n&&c<n&&(x===a&&y===b&&z===c||x===b&&y===c&&z===a||x===c&&y===a&&z===b));
 }
 mesh.vb=vb.length;mesh.ib=ib.length;
 parts.push(vb,ib);
}
assert.equal(offset,block.length);
const json=Buffer.from(JSON.stringify(header)),size=Buffer.alloc(4);
size.writeUInt32LE(json.length);
const input=Buffer.concat([size,json,Buffer.alloc(-json.length&3),...parts]);
console.log('meshes',header.meshes.length,'nodes',header.nodes.length,'materials',header.materials.length,'source geometry',offset,'json',json.length,'raw',input.length);
const packed=gzip(input,{level:9});
write(join(out,'rest.bin'),packed);
console.log('packed',packed.length);
