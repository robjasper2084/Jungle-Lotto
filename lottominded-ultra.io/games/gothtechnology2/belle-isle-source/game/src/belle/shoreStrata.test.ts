import test from 'node:test';
import assert from 'node:assert/strict';
import {buildShoreStrata,SHORE_STRATA_MAX_EDGES} from './shoreStrata.ts';
import {buildRiverBank,riverBankFrames} from './riverBank.ts';
import {shoreStoneGeometry} from './shoreStone.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {readFileSync} from 'node:fs';
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
test('lagoon sediment stays visual-only and within the existing geometry budget',()=>{
 const before=JSON.stringify(map);
 const result=buildShoreStrata(map);
 assert.equal(JSON.stringify(map),before);
 assert(result.stats.edges>100);
 assert(result.stats.edges<=SHORE_STRATA_MAX_EDGES);
 assert.equal(result.positions.length,result.colors.length);
 assert.equal(result.positions.length/3*2,result.uv.length);
 assert.equal(result.indices.length,result.stats.triangles*3);
 assert(result.positions.every(Number.isFinite));
 assert(result.colors.every(x=>x>=0&&x<=1&&Number.isFinite(x)));
 assert(result.indices.every(i=>i>=0&&i<result.positions.length/3));
 assert(result.stones.length>100);
 assert(result.sedges.length>100);
 assert(result.sedges.every(({y,sy})=>y>.85&&y<1.36&&y+sy*.65>1.05),'wetland blades grow through the waterline from the submerged bank');
 assert(result.stones.every(({x,y,z,sx})=>Number.isFinite(x+z)&&y>1.05&&y<2.1&&sx<.6));
 let start=0;
 for(const [end,x,y,z,hx,hy,hz] of result.ranges){
  for(let i=start;i<end;i++){
   const v=result.indices[i]*3,p=result.positions;
   assert(Math.fround(p[v])>=x&&Math.fround(p[v])<=hx&&Math.fround(p[v+1])>=y&&Math.fround(p[v+1])<=hy&&Math.fround(p[v+2])>=z&&Math.fround(p[v+2])<=hz);
  }
  start=end;
 }
 assert.equal(start,result.indices.length);
});

test('neighboring river faces share the turf and waterline vertices through the closing edge',()=>{
 const terrain=new ParkTerrain(map),geometry=buildRiverBank(map,terrain);
 const [river,beach]=geometry.groups;
 assert(river.count>0&&beach.count>0,'natural and swim-beach faces need their own materials');
 assert.equal(river.count+beach.count,geometry.index!.count);
 const positions=geometry.getAttribute('position'),fractions=geometry.getAttribute('bankAcross');
 const width=4;
 const rings=[map.island,...(map.outerIslets??[]).map(item=>item.points)];
 let start=0;
 const indices=Array.from(geometry.index!.array);
 for(const ring of rings){
  const frames=riverBankFrames(ring);
  if(!frames.length)continue;
  for(const [pointIndex,frame] of frames.entries()){
   const lip=start+pointIndex*width,foot=lip+width-1;
   assert.equal(fractions.getX(lip),0);
   assert.equal(fractions.getX(foot),1);
   assert(Math.abs(positions.getX(lip)-frame.point[0])<.001);
   assert(Math.abs(positions.getZ(lip)-frame.point[1])<.001);
   assert(Math.abs(positions.getY(foot)+.1)<.0001);
   assert(Math.hypot(...frame.normal)<=1.4500001);
  }
  const last=start+(frames.length-1)*width;
  assert(indices.some((vertex,i)=>i%3===0&&indices.slice(i,i+3).some(v=>v>=last&&v<last+width)
   &&indices.slice(i,i+3).some(v=>v>=start&&v<start+width)),'the closing segment must share its vertices with the first segment');
  start+=frames.length*width;
 }
 assert.equal(start,positions.count);
 geometry.dispose();
});

test('weathered riprap keeps the original per-stone triangle count and valid smooth normals',()=>{
 const rock=shoreStoneGeometry(),position=rock.getAttribute('position'),normal=rock.getAttribute('normal');
 assert.equal(position.count/3,80);
 for(let i=0;i<position.count;i++){
  assert(Math.abs(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i))-1)<.0001);
 }
 rock.dispose();
});

test('canal corners and island holes use shared banks on the water side of the path',()=>{
 const rim=[[0,0],[24,0],[24,24],[0,24],[0,0]] as [number,number][];
 const island=[[10,10],[14,10],[14,14],[10,14],[10,10]] as [number,number][];
 const result=buildShoreStrata({...map,waterSources:[],water:[{id:'canal',name:'Canal',points:rim,holes:[island]}]});
 const points=result.positions;
 assert.equal(result.stats.triangles,result.stats.edges*6);
 assert.equal(points.length/3,result.stats.edges*4,'every joined row is stored once');
 for(let i=0;i<points.length;i+=12){
  const [x,y,z]=points.slice(i,i+3);
  const [footX,footY,footZ]=points.slice(i+9,i+12);
  assert(y>2&&footY<1.05);
  assert(footX>0&&footX<24&&footZ>0&&footZ<24);
  if(x>=10&&x<=14&&z>=10&&z<=14)assert(footX<10||footX>14||footZ<10||footZ>14);
 }
 const uses=result.indices.filter(v=>v===0).length;
 assert(uses>=2,'first row closes with the last bank segment');
});
