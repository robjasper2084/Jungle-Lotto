import {MeshoptEncoder as encoder,MeshoptDecoder as decoder} from 'meshoptimizer';
import {createRequire} from 'node:module';
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const src=process.argv[2],out='public/belle/approach',hash=x=>createHash('sha256').update(x).digest('hex');
const meta=JSON.parse(read(join(src,'result/index.json')));
const block=gunzipSync(read(join(src,'result/blocks.bin')));
const visibility=read(join(src,'result/visibility.bin'));
meta.finishes=JSON.parse(read(join(src,'result/finishes.json')));
assert.equal(meta.finishes.length,meta.materials.length);
assert.equal(visibility.length,meta.vertices);
let corner=0;
await Promise.all([encoder.ready,decoder.ready]);
let offset=0;
const data=[];
for(const tile of meta.tiles){
 const [, , , ,n,ni]=tile,padded=(n+3)&~3;
 const verts=Buffer.alloc(n*12),flat=offset+padded*6,material=offset+padded*9;
 for(let i=0;i<n;i++){
  block.copy(verts,i*12,offset+i*6,offset+i*6+6);
  verts[i*12+6]=visibility[corner++];
  block.copy(verts,i*12+8,flat+i*3,flat+i*3+3);
  verts[i*12+11]=block[material+i];
 }
 offset+=padded*10;
 const iw=n>65535?4:2,faces=block.subarray(offset,offset+ni*iw);
 offset+=(ni*iw+3)&~3;
 const encoded=encoder.encodeVertexBufferLevel(verts,n,12,3,0);
 const ix=encoder.encodeIndexBuffer(faces,ni,iw);
 const test=Buffer.alloc(n*12),restore=Buffer.alloc(ni*iw);
 decoder.decodeVertexBuffer(test,n,12,encoded);decoder.decodeIndexBuffer(restore,ni,iw,ix);
 assert.deepEqual(verts,test);
 // Meshoptimizer may cyclically rotate triangles. Compare all three directed edges.
 for(let j=0;j<ni;j+=3){
  let a=[0,1,2].map(k=>faces.readUIntLE((j+k)*iw,iw));
  let b=[0,1,2].map(k=>restore.readUIntLE((j+k)*iw,iw));
  assert(a.some((_,r)=>a[r]===b[0]&&a[(r+1)%3]===b[1]&&a[(r+2)%3]===b[2]));
 }
 data.push(encoded,ix);tile.push(encoded.length,ix.length);
}
assert.equal(offset,block.length);
const raw=Buffer.concat(data);
const packed=gzipSync(raw,{level:9});meta.bytes=raw.length;meta.sha256=hash(packed);
console.log('geometry',raw.length,packed.length);
write(out+'/district.bin',packed);
const sharp=createRequire(import.meta.url)('sharp');
const images=[['Higgsfield_Brick.png','brick'],['Higgsfield_Limestone.png','ashlar'],['Higgsfield_Mural.png','mural'],['brick-color.webp','honey'],['concrete-color.webp','concrete']];
meta.maps=[];
for(const [filename,name] of images){
 const img=read(join(src,filename));
 const bin=filename.endsWith('webp')?img:await sharp(img).webp({quality:93,effort:5}).toBuffer();
 write(out+'/'+name+'.webp',bin);
 const {width,height}=await sharp(bin).metadata();
 meta.maps.push({name,width,height,sha256:hash(bin),bytes:bin.length});
 console.log(name,width,height,bin.length);
}
write('src/belle/jeffersonDistrict.json',JSON.stringify(meta)+'\n');
