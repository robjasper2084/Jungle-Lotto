import test from 'node:test';
import assert from 'node:assert/strict';
import {searchNonpruningFewTurnExteriorGrid} from './staged-landmark-exterior-view-grid-search.mjs';

test('all 3x3 obstacle masks preserve original non-pruning reachability and minimize corner-count then hop depth',()=>{
 const width=3,points=Array.from({length:9},(_,i)=>({x:i%3,z:Math.floor(i/3)})),first=4;
 let count=0;
 for(let mask=0;mask<256;mask++)for(const rejected of [false,true]){
  const ground=points.map((_,i)=>({walkable:i===first||Boolean(mask&(1<<(i<first?i:i-1)))})),blocked=new Set(rejected?['0:1','1:4','4:8']:[]),edges=[];
  for(let a=0;a<9;a++)for(let b=0;b<9;b++){
   if(a===b||!ground[a].walkable||!ground[b].walkable)continue;
   const dx=points[b].x-points[a].x,dz=points[b].z-points[a].z,key=a<b?a+':'+b:b+':'+a;
   if(Math.abs(dx)>1||Math.abs(dz)>1||blocked.has(key))continue;
   edges.push({a,b,corner:Number(Boolean(dx&&dz&&(!ground[a+dx].walkable||!ground[a+dz*3].walkable)))});
  }
  // Exhaustive Bellman-Ford reference, independent of the candidate heap.
  const cost=Array.from({length:9},()=>Infinity);cost[first]=0;
  for(let round=0;round<8;round++)for(const e of edges)cost[e.b]=Math.min(cost[e.b],cost[e.a]+e.corner*10+1);
  const r=searchNonpruningFewTurnExteriorGrid({points,width,first,ground,blocked,conservativeCorners:true});
  assert.equal(new Set(r.queue).size,r.queue.length);
  for(let goal=0;goal<9;goal++){
   assert.equal(r.parent[goal]>=0,Number.isFinite(cost[goal]));
   if(r.parent[goal]<0)continue;
   assert.equal(r.corners[goal]*10+r.depth[goal],cost[goal]);
   const path=[goal];while(path.at(-1)!==first){assert(path.length<10,'No parent cycle');path.push(r.parent[path.at(-1)]);}path.reverse();
   let corners=0,turns=0;
   for(let i=1;i<path.length;i++){const edge=edges.find(e=>e.a===path[i-1]&&e.b===path[i]);assert(edge);corners+=edge.corner;if(i>1&&path[i]-path[i-1]!==path[i-1]-path[i-2])turns++;}
   assert.equal(corners,r.corners[goal]);assert.equal(path.length-1,r.depth[goal]);assert.equal(turns,r.turns[goal]);
  }
  count++;
 }
 assert.equal(count,512);
});

test('known blocked orthogonal ground orders a diagonal later without claiming physical clearance',()=>{
 const points=Array.from({length:9},(_,i)=>({x:i%3,z:Math.floor(i/3)})),ground=points.map((_,i)=>({walkable:[0,4,8].includes(i)}));
 const r=searchNonpruningFewTurnExteriorGrid({points,width:3,first:0,ground,blocked:new Set(),conservativeCorners:true});
 assert.deepEqual(r.queue,[0,4,8]);assert.equal(r.corners[8],2);assert.equal(r.depth[8],2);
 const rejected=searchNonpruningFewTurnExteriorGrid({points,width:3,first:0,ground,blocked:new Set(['0:4']),conservativeCorners:true});assert.equal(rejected.parent[8],-1);
});
