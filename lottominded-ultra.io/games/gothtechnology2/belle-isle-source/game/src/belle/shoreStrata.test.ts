import test from 'node:test';
import assert from 'node:assert/strict';
import {buildShoreStrata,SHORE_STRATA_MAX_EDGES} from './shoreStrata.ts';
import {buildRiverBank,riverBankFrames} from './riverBank.ts';
import {shoreStoneGeometry} from './shoreStone.ts';
import {ParkTerrain,type ParkMap} from './terrain.ts';
import {readFileSync} from 'node:fs';
const map:ParkMap=JSON.parse(readFileSync(new URL('../../public/belle/map.json',import.meta.url),'utf8'));
test('lagoon sediment stays visual-only and within the existing geometry budget',()=>{
 const terrain=new ParkTerrain(map),before=JSON.stringify(map);
 const result=buildShoreStrata(map,terrain);
 assert.equal(JSON.stringify(map),before);
 assert(result.stats.edges>100);
 assert(result.stats.edges<=SHORE_STRATA_MAX_EDGES);
 assert.equal(result.positions.length,result.colors.length);
 assert.equal(result.positions.length/3*2,result.uv.length);
 assert.equal(result.indices.length,result.stats.triangles*3);
 assert(result.positions.every(Number.isFinite));
 assert(result.colors.every(x=>x>=0&&x<=1&&Number.isFinite(x)));
 assert(result.indices.every(i=>i>=0&&i<result.positions.length/3));
 let start=0;
 for(const [end,x,y,z,hx,hy,hz] of result.ranges){
  for(let i=start;i<end;i++){
   const v=result.indices[i]*3,p=result.positions;
   assert(p[v]>=x&&p[v]<=hx&&p[v+1]>=y&&p[v+1]<=hy&&p[v+2]>=z&&p[v+2]<=hz);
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
