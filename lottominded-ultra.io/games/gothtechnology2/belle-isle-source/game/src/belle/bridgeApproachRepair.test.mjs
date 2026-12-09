import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bridgeApproachFrame,approachGrade,approachMesh,repairBridgePavement} from './bridgeApproachRepair.mjs';
const root=new URL('../../public/belle/',import.meta.url),map=JSON.parse(readFileSync(new URL('map.json',root))),bridge=map.bridge,frame=bridgeApproachFrame(bridge);
const meta=JSON.parse(readFileSync(new URL('pavement.json',root))),bytes=readFileSync(new URL('pavement.bin',root));
const {L}=frame;
function faces(meta,bytes,part,visit){
 const v=new Float32Array(bytes.buffer,bytes.byteOffset+part.offset,part.vertices*meta.stride);
 for(let i=0;i<part.indices.length;i+=3){
  const ids=part.indices.slice(i,i+3),ps=ids.map(id=>[...v.subarray(id*8,id*8+3)]),q=ps.map(([x,y,z])=>frame.project(x,z)),lo=Math.min(...q.map(p=>p.s)),hi=Math.max(...q.map(p=>p.s)),left=Math.min(...q.map(p=>p.side)),right=Math.max(...q.map(p=>p.side));
  visit({ids,ps,lo,hi,left,right});
 }
}
function measure(meta,bytes){let cliff=0,overlap=0;for(const part of meta.groups)faces(meta,bytes,part,({ps,lo,hi,left,right})=>{
 if(left>16||right< -16||!(hi> -5&&lo<5||hi>L-5&&lo<L+5))return;
 const rise=Math.max(...ps.map(p=>p[1]))-Math.min(...ps.map(p=>p[1])),span=Math.max(...ps.map((p,j)=>Math.hypot(p[0]-ps[(j+1)%3][0],p[2]-ps[(j+1)%3][2])));
 if(rise>.3&&span<2)cliff++;
 if(hi>.001&&lo<5&&lo>=-5||hi>L-2&&lo<L-.001&&hi<L+5)overlap++;
 });return {cliff,overlap};}
const far=({lo,hi,left,right})=>left>16||right< -16||!(hi>-.201&&lo<5.001||hi>L-2.001&&lo<L+.201);
const underpass=({lo,hi,left,right})=>lo>=L-28&&hi<=L-15&&left>=-16&&right<=16;
test('actual original pavement removes the two reviewed deck overlaps without altering the lower trail or remote faces',()=>{
 const before=measure(meta,bytes),out=repairBridgePavement(meta,bytes,bridge),after=measure(out.meta,out.bytes);
 assert(before.cliff>0&&before.overlap>0,'original defect fixture is present');
 assert.deepEqual(after,{cliff:0,overlap:0});
 let lower=0;
 for(let i=0;i<meta.groups.length;i++){
  const a=meta.groups[i],b=out.meta.groups[i];
  assert.deepEqual(Buffer.from(out.bytes.subarray(b.offset,b.offset+a.vertices*32)),bytes.subarray(a.offset,a.offset+a.vertices*32),'original packed vertex bytes');
  const oldFar=[],newFar=[],oldLower=[],newLower=[];
  faces(meta,bytes,a,row=>{if(far(row))oldFar.push(row.ids);if(underpass(row))oldLower.push(row.ids);});
  faces(out.meta,out.bytes,b,row=>{if(far(row))newFar.push(row.ids);if(underpass(row))newLower.push(row.ids);});
  assert.deepEqual(newFar,oldFar,'unaffected triangle indices and order');
  assert.deepEqual(newLower,oldLower,'genuine ground trail below bridge remains');
  lower+=oldLower.length;
  if(b.ranges.length)assert.equal(b.ranges.at(-1)[0],b.indices.length);
  for(const r of b.ranges)assert.equal(r[0]%3,0);
 }
 assert(lower>0,'test covers real underpass trail');
 assert(out.meta.bytes-bytes.length<40000,'bounded local asset addition');
});
test('original ramp top grid and materials retain their profile with an outward-facing end closure',()=>{
 const height=(x,z,ref)=>{const p=frame.project(x,z);if(p.s>=-1e-4&&p.s<=L+1e-4&&Math.abs(p.side)<=13.05)return ref===2?2:6+4*Math.sin(Math.PI*p.s/L);if(p.s<0||p.s>L)return approachGrade(frame,p.s<0?0:L,p.s,p.side);return 2;};
 for(const [start,end]of [[-180,0],[L,L+110]]){
  const mesh=approachMesh(bridge,start,end,height),row=start<0?40:0,station=start<0?0:L;
  assert.equal(mesh.topVertexCount,1353);assert.equal(mesh.topIndexCount,7680);
  assert(mesh.indices.length>mesh.topIndexCount);
  for(let i=0;i<=32;i++){const index=(row*33+i)*3,side=-38+76*i/32;assert(Math.abs(mesh.vertices[index+1]-approachGrade(frame,station,station,side)-.006)<1e-6);}
  for(let i=mesh.topIndexCount;i<mesh.indices.length;i+=3){
   const [a,b,c]=mesh.indices.slice(i,i+3).map(id=>mesh.vertices.slice(id*3,id*3+3)),ab=b.map((v,j)=>v-a[j]),ac=c.map((v,j)=>v-a[j]),nx=ab[1]*ac[2]-ab[2]*ac[1],nz=ab[0]*ac[1]-ab[1]*ac[0];
   assert((start<0?1:-1)*(nx*frame.ux+nz*frame.uz)>0,'cap faces the original bridge, not into the hill');
   for(const p of [a,b,c])assert(Math.abs(frame.project(p[0],p[2]).s-station)<1e-6,'closure stays exactly at seam');
  }
 }
});
test('unreviewed pavement crossing an inner joint window is rejected, not removed',()=>{
 const rows=[[1,0],[6,1],[-1,1]].flatMap(([s,w])=>{const [x,z]=frame.world(s,w);return[x,2.065,z,0,1,0,x/8,z/8];});
 const data=new Uint8Array(new Float32Array(rows).buffer);
 assert.throws(()=>repairBridgePavement({stride:8,bytes:data.byteLength,groups:[{kind:'concrete',offset:0,vertices:3,indices:[0,1,2],ranges:[]}]},data,bridge),/Unreviewed pavement crosses/);
});
